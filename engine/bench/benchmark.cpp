#include "order_book.hpp"

#include <chrono>
#include <cstdint>
#include <iostream>
#include <random>

int main(int argc, char** argv) {
  const int orders = argc > 1 ? std::stoi(argv[1]) : 100'000;
  odysseus::OrderBook book;
  std::mt19937_64 rng(42);
  std::uniform_int_distribution<int> offset(-20, 20);
  std::uniform_int_distribution<int> quantity(1, 500);
  const auto started = std::chrono::steady_clock::now();
  for (int i = 0; i < orders; ++i) {
    const auto side = (i % 2 == 0) ? odysseus::Side::Buy : odysseus::Side::Sell;
    book.submit(side, 17'543 + offset(rng), quantity(rng));
  }
  const auto elapsed_ns = std::chrono::duration_cast<std::chrono::nanoseconds>(
    std::chrono::steady_clock::now() - started).count();
  const auto elapsed_ms = static_cast<double>(elapsed_ns) / 1'000'000.0;
  const auto throughput = orders / (static_cast<double>(elapsed_ns) / 1'000'000'000.0);
  std::cout << "{\"orders\":" << orders << ",\"elapsed_ms\":" << elapsed_ms
            << ",\"orders_per_second\":" << static_cast<std::uint64_t>(throughput) << "}\n";
}
