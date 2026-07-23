#pragma once

#include <cstdint>
#include <optional>
#include <string>

namespace odysseus {
struct RiskLimits {
  std::int64_t max_quantity{10'000};
  std::int64_t max_notional_ticks{100'000'000};  // $1,000,000.00 in cents.
};

class RiskEngine {
 public:
  explicit RiskEngine(RiskLimits limits = {}) : limits_(limits) {}
  std::optional<std::string> validate(std::int64_t price_ticks, std::int64_t quantity) const {
    if (price_ticks <= 0 || quantity <= 0) return "price and quantity must be positive";
    if (quantity > limits_.max_quantity) return "quantity exceeds limit";
    if (price_ticks > limits_.max_notional_ticks / quantity) return "notional exceeds limit";
    return std::nullopt;
  }
 private:
  RiskLimits limits_;
};
}  // namespace odysseus
