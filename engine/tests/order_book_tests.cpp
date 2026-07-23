#include "order_book.hpp"
#include "risk_engine.hpp"

#include <cstdlib>
#include <iostream>

namespace {
void require(bool condition, const char* message) {
  if (!condition) { std::cerr << "FAILED: " << message << '\n'; std::exit(1); }
}
}

int main() {
  using namespace odysseus;
  OrderBook book;
  const auto first = book.submit(Side::Sell, 10'000, 100);
  const auto second = book.submit(Side::Sell, 10'000, 100);
  const auto fill = book.submit(Side::Buy, 10'000, 150);
  require(fill.executed == 150 && fill.remaining == 0, "partial fill must execute available quantity");
  require(book.cancel(first.order_id) == false, "fully filled first FIFO order must not be cancellable");
  require(book.cancel(second.order_id) == true, "second FIFO order must be resting and cancellable");

  OrderBook non_crossing;
  const auto bid = non_crossing.submit(Side::Buy, 9'900, 10);
  const auto ask = non_crossing.submit(Side::Sell, 10'000, 10);
  require(bid.remaining == 10 && ask.remaining == 10, "non-crossing orders must rest");

  RiskEngine risk;
  require(risk.validate(10'000, 100).has_value() == false, "valid order must pass risk");
  require(risk.validate(10'000, 20'000).has_value(), "oversized quantity must fail risk");
  require(risk.validate(10'000'000, 100).has_value(), "oversized notional must fail risk");

  OrderBook bounded_history;
  for (int i = 0; i < 1'001; ++i) {
    bounded_history.submit(Side::Sell, 10'000, 1);
    bounded_history.submit(Side::Buy, 10'000, 1);
  }
  require(bounded_history.trade_history_size() == 1'000, "trade history must retain a bounded 1,000-event tape");
  std::cout << "All Odysseus C++ tests passed\n";
}
