#pragma once

#include <algorithm>
#include <chrono>
#include <cstdint>
#include <deque>
#include <iomanip>
#include <map>
#include <optional>
#include <sstream>
#include <string>
#include <vector>

namespace odysseus {

enum class Side { Buy, Sell };

struct Order {
  std::uint64_t id{};
  Side side{};
  std::int64_t price_ticks{};  // 1 tick = $0.01; integer prices avoid floating-point errors.
  std::int64_t remaining{};
  std::uint64_t sequence{};
};

struct Trade {
  std::uint64_t id{};
  Side aggressor{};
  std::int64_t price_ticks{};
  std::int64_t quantity{};
  std::uint64_t epoch_ms{};
};

struct SubmitResult {
  std::uint64_t order_id{};
  std::int64_t remaining{};
  std::int64_t executed{};
  std::uint64_t elapsed_ns{};
};

inline std::string price_string(std::int64_t ticks) {
  std::ostringstream out;
  out << (ticks < 0 ? "-" : "") << std::llabs(ticks) / 100 << "."
      << std::setw(2) << std::setfill('0') << std::llabs(ticks) % 100;
  return out.str();
}

inline std::int64_t parse_price(const std::string& value) {
  const auto point = value.find('.');
  const auto whole = std::stoll(point == std::string::npos ? value : value.substr(0, point));
  std::string cents = point == std::string::npos ? "" : value.substr(point + 1);
  cents = (cents + "00").substr(0, 2);
  return whole * 100 + std::stoll(cents);
}

class OrderBook {
 public:
  SubmitResult submit(Side side, std::int64_t price_ticks, std::int64_t quantity) {
    const auto started_at = std::chrono::steady_clock::now();
    Order incoming{next_order_id_++, side, price_ticks, quantity, next_sequence_++};
    if (side == Side::Buy) match(incoming, asks_, [](std::int64_t incoming_price, std::int64_t best_price) {
      return incoming_price >= best_price;
    });
    else match(incoming, bids_, [](std::int64_t incoming_price, std::int64_t best_price) {
      return incoming_price <= best_price;
    });
    if (incoming.remaining > 0) {
      if (side == Side::Buy) bids_[incoming.price_ticks].push_back(incoming);
      else asks_[incoming.price_ticks].push_back(incoming);
    }
    const auto elapsed = static_cast<std::uint64_t>(std::chrono::duration_cast<std::chrono::nanoseconds>(
      std::chrono::steady_clock::now() - started_at).count());
    latencies_ns_.push_back(elapsed);
    if (latencies_ns_.size() > 1024) latencies_ns_.pop_front();
    ++orders_processed_;
    return SubmitResult{incoming.id, incoming.remaining, quantity - incoming.remaining, elapsed};
  }

  bool cancel(std::uint64_t id) {
    return erase_order(bids_, id) || erase_order(asks_, id);
  }

  std::size_t trade_history_size() const { return trades_.size(); }

  std::string snapshot_json() const {
    std::ostringstream out;
    out << "{\"bids\":"; write_levels(out, bids_); out << ",\"asks\":"; write_levels(out, asks_);
    out << ",\"trades\":[";
    bool first = true;
    std::size_t emitted_trades = 0;
    for (const auto& trade : trades_) {
      if (emitted_trades++ >= kMaxSnapshotTrades) break;
      if (!first) out << ',';
      first = false;
      out << "{\"id\":\"trd_" << trade.id << "\",\"price\":" << price_string(trade.price_ticks)
          << ",\"quantity\":" << trade.quantity << ",\"side\":\""
          << (trade.aggressor == Side::Buy ? "buy" : "sell") << "\",\"timestamp\":\"" << trade.epoch_ms << "\"}";
    }
    out << "],\"best_bid\":"; write_best(out, bids_);
    out << ",\"best_ask\":"; write_best(out, asks_);
    const auto bid = best(bids_); const auto ask = best(asks_);
    out << ",\"spread\":";
    if (bid && ask) out << price_string(*ask - *bid); else out << "null";
    out << ",\"engine_metrics\":{\"orders_processed\":" << orders_processed_
        << ",\"trades_executed\":" << total_trades_executed_
        << ",\"avg_match_ns\":" << average_latency_ns()
        << ",\"p95_match_ns\":" << percentile_latency_ns(95) << '}';
    return out << '}', out.str();
  }

 private:
  using BidLevels = std::map<std::int64_t, std::deque<Order>, std::greater<>>;
  using AskLevels = std::map<std::int64_t, std::deque<Order>>;
  BidLevels bids_;
  AskLevels asks_;
  // Retain the full bounded tape for engine consumers, but keep the
  // dashboard snapshot compact enough for a single WebSocket message.
  static constexpr std::size_t kMaxTradeHistory = 1'000;
  static constexpr std::size_t kMaxSnapshotTrades = 100;
  std::deque<Trade> trades_;
  std::deque<std::uint64_t> latencies_ns_;
  std::uint64_t next_order_id_{1}, next_trade_id_{1}, next_sequence_{1};
  std::uint64_t orders_processed_{};
  std::uint64_t total_trades_executed_{};

  static std::uint64_t now_ms() {
    return static_cast<std::uint64_t>(std::chrono::duration_cast<std::chrono::milliseconds>(
      std::chrono::system_clock::now().time_since_epoch()).count());
  }
  template <typename Levels> static std::optional<std::int64_t> best(const Levels& levels) {
    if (levels.empty()) return std::nullopt;
    return levels.begin()->first;
  }
  template <typename Levels> static void write_best(std::ostringstream& out, const Levels& levels) {
    const auto value = best(levels); if (value) out << price_string(*value); else out << "null";
  }
  template <typename Levels> static void write_levels(std::ostringstream& out, const Levels& levels) {
    out << '['; bool first = true; int count = 0;
    for (const auto& [price, queue] : levels) {
      if (count++ == 8) break;
      if (!first) out << ',';
      first = false;
      std::int64_t size = 0; for (const auto& order : queue) size += order.remaining;
      out << "{\"price\":" << price_string(price) << ",\"size\":" << size << ",\"orders\":" << queue.size() << '}';
    }
    out << ']';
  }
  template <typename Levels> static bool erase_order(Levels& levels, std::uint64_t id) {
    for (auto level = levels.begin(); level != levels.end(); ++level) {
      auto& queue = level->second;
      const auto found = std::find_if(queue.begin(), queue.end(), [id](const Order& order) { return order.id == id; });
      if (found == queue.end()) continue;
      queue.erase(found); if (queue.empty()) levels.erase(level); return true;
    }
    return false;
  }
  template <typename Levels, typename Crosses> void match(Order& incoming, Levels& opposite, Crosses crosses) {
    while (incoming.remaining > 0 && !opposite.empty()) {
      const auto best_level = opposite.begin();
      if (!crosses(incoming.price_ticks, best_level->first)) break;
      auto& queue = best_level->second;
      auto& resting = queue.front();
      const auto filled = std::min(incoming.remaining, resting.remaining);
      incoming.remaining -= filled;
      resting.remaining -= filled;
      trades_.push_front(Trade{next_trade_id_++, incoming.side, best_level->first, filled, now_ms()});
      ++total_trades_executed_;
      if (trades_.size() > kMaxTradeHistory) trades_.pop_back();
      if (resting.remaining == 0) queue.pop_front();
      if (queue.empty()) opposite.erase(best_level);
    }
  }
  std::uint64_t average_latency_ns() const {
    if (latencies_ns_.empty()) return 0;
    std::uint64_t total = 0; for (const auto value : latencies_ns_) total += value;
    return total / latencies_ns_.size();
  }
  std::uint64_t percentile_latency_ns(int percentile) const {
    if (latencies_ns_.empty()) return 0;
    std::vector<std::uint64_t> sorted(latencies_ns_.begin(), latencies_ns_.end());
    std::sort(sorted.begin(), sorted.end());
    const auto index = static_cast<std::size_t>((sorted.size() - 1) * percentile / 100);
    return sorted[index];
  }
};
}  // namespace odysseus
