# Odysseus Market Engine

[![C++ tests](https://github.com/tapia0250-cmyk/odysseus-market-engine/actions/workflows/cpp-tests.yml/badge.svg)](https://github.com/tapia0250-cmyk/odysseus-market-engine/actions/workflows/cpp-tests.yml)

> A **C++20 matching-engine portfolio simulation** with a real-time React trading terminal. It is an educational paper market only: no broker, real market data, user accounts, or real money.

**[Open the live demo](https://odysseus-market-engine.onrender.com)**

> The free live environment may need a few seconds to wake after a period of inactivity.

<p align="center">
  <img src="docs/odysseus-logo.gif" alt="Odysseus animated logo" width="420" />
</p>

![Odysseus Market Engine dashboard demo](docs/odysseus-demo.gif)

## Why this project

Odysseus models the small, important part of an electronic exchange that decides whether an incoming order should rest or trade. The project focuses on price-time priority, deterministic matching behavior, bounded memory, and a dashboard that makes the result observable.

## Architecture

```text
React / TanStack dashboard
          │ REST + WebSocket
          ▼
Node gateway (transport only)
          │ line protocol over stdin/stdout
          ▼
C++20 Odysseus engine
  ├─ std::map price levels (best-price lookup)
  ├─ std::deque per level (FIFO time priority)
  ├─ risk checks (max size / max notional)
  └─ bounded trade tape (last 1,000 executions)
```

The Node gateway does not decide matching behavior; it forwards commands to the C++ engine and broadcasts returned snapshots.

## Features

- Limit orders with best-price, price-time priority
- Partial fills and residual resting liquidity
- Order cancellation through `DELETE /api/orders/{id}`
- Integer-cent prices; no floating-point money values in the matching core
- Per-order quantity and notional risk limits
- Live order book, trade tape, spread, chart, and measured engine p95 latency
- Deterministic C++ tests and benchmark executable

## Repository layout

```text
engine/                 C++20 matching engine, tests, and benchmark
  include/              order book and risk engine
  src/                  line-protocol engine executable
  tests/                deterministic matching tests
  bench/                reproducible benchmark
dashboard/              React/TanStack trading terminal
cpp-gateway.js          REST/WebSocket transport to the C++ executable
```

## Run locally

Prerequisites: a C++20 compiler, CMake 3.20+, Node.js 20+, and npm. The C++ build uses CMake on Windows, macOS, and Linux.

```bash
cmake -S engine -B engine/build -DCMAKE_BUILD_TYPE=Release
cmake --build engine/build --config Release
```

On Windows, the default Visual Studio generator may place the executable under `engine/build/Release/`; on macOS and Linux it is normally at `engine/build/`. The gateway handles both locations automatically.

Start the gateway from the repository root:

```bash
node cpp-gateway.js
```

In another terminal, start the dashboard:

```bash
cd dashboard
npm ci
npm run dev -- --port 4174
```

Open `http://localhost:4174`.

## Tests

```bash
ctest --test-dir engine/build --output-on-failure --build-config Release
```

Covered behavior: FIFO at a price level, partial fills, non-crossing orders, cancellation, and risk rejection.

## Benchmark

The benchmark uses a fixed random seed and accepts an order count, making results comparable on the same machine:

```bash
# macOS / Linux / MinGW
./engine/build/odysseus_benchmark 100000

# Windows Visual Studio generator
.\engine\build\Release\odysseus_benchmark.exe 100000
```

It reports JSON with elapsed milliseconds and orders per second. Do not compare results between different machines as though they were a production latency guarantee.

## Deliberately out of scope

This is not a production exchange. Multi-symbol routing, market/IOC/FOK orders, persistence, recovery, authentication, portfolios, position-aware risk, market-data ingestion, and a native C++ network stack are intentionally excluded.
