#include "order_book.hpp"
#include "risk_engine.hpp"

#include <iostream>
#include <sstream>
#include <string>

int main() {
  odysseus::OrderBook book;
  odysseus::RiskEngine risk;
  std::string line;
  while (std::getline(std::cin, line)) {
    std::istringstream input(line);
    std::string command;
    input >> command;
    if (command == "ORDER") {
      std::string side, price; std::int64_t quantity{};
      input >> side >> price >> quantity;
      if ((side != "BUY" && side != "SELL") || price.empty() || quantity <= 0) {
        std::cout << "{\"error\":\"invalid order\"}" << std::endl;
        continue;
      }
      const auto price_ticks = odysseus::parse_price(price);
      if (const auto rejection = risk.validate(price_ticks, quantity)) {
        std::cout << "{\"error\":\"risk rejected: " << *rejection << "\"}" << std::endl;
        continue;
      }
      const auto result = book.submit(side == "BUY" ? odysseus::Side::Buy : odysseus::Side::Sell, price_ticks, quantity);
      std::cout << "{\"order_id\":" << result.order_id << ",\"remaining\":" << result.remaining
                << ",\"executed\":" << result.executed << ",\"elapsed_ns\":" << result.elapsed_ns
                << ",\"snapshot\":" << book.snapshot_json() << "}" << std::endl;
    } else if (command == "CANCEL") {
      std::uint64_t id{}; input >> id;
      std::cout << "{\"cancelled\":" << (book.cancel(id) ? "true" : "false") << ",\"snapshot\":" << book.snapshot_json() << "}" << std::endl;
    } else if (command == "SNAPSHOT") {
      std::cout << book.snapshot_json() << std::endl;
    } else if (command == "QUIT") {
      return 0;
    } else {
      std::cout << "{\"error\":\"unknown command\"}" << std::endl;
    }
  }
}
