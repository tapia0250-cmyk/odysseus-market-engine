/**
 * Odysseus gateway: the web layer only transports events. Matching, FIFO
 * queues, price levels and fills live in engine/src/main.cpp (C++20).
 */
const http = require("http");
const crypto = require("crypto");
const fs = require("fs");
const path = require("path");
const { spawn } = require("child_process");
const readline = require("readline");

const root = __dirname;
const frontendPort = Number(process.env.FRONTEND_PORT || 4174);
const executable = process.platform === "win32" ? "odysseus_engine.exe" : "odysseus_engine";
const engineBuild = path.join(root, "engine", "build");
const binary = [
  path.join(engineBuild, executable),
  path.join(engineBuild, "Release", executable),
  path.join(engineBuild, "Debug", executable),
].find(fs.existsSync);
if (!binary) throw new Error("C++ engine missing. Build it first: cmake -S engine -B engine/build && cmake --build engine/build");

const engine = spawn(binary, [], { stdio: ["pipe", "pipe", "inherit"] });
const replies = [];
let buffered = "";
const sockets = new Set();
engine.stdout.on("data", (chunk) => {
  buffered += chunk;
  let newline;
  while ((newline = buffered.indexOf("\n")) >= 0) {
    const line = buffered.slice(0, newline); buffered = buffered.slice(newline + 1);
    const next = replies.shift();
    if (next) next.resolve(JSON.parse(line));
  }
});
engine.on("exit", () => {
  while (replies.length) replies.shift().reject(new Error("Odysseus C++ engine stopped"));
});
function command(line) {
  return new Promise((resolve, reject) => { replies.push({ resolve, reject }); engine.stdin.write(`${line}\n`); });
}
function send(socket, payload) {
  const data = Buffer.from(JSON.stringify(payload));
  // Encode the complete WebSocket payload length. The trade tape grows over
  // time, so a two-byte length can eventually wrap and make browsers parse
  // truncated JSON frames as independent messages.
  let header;
  if (data.length < 126) {
    header = Buffer.from([0x81, data.length]);
  } else if (data.length <= 0xffff) {
    header = Buffer.alloc(4);
    header[0] = 0x81;
    header[1] = 126;
    header.writeUInt16BE(data.length, 2);
  } else {
    header = Buffer.alloc(10);
    header[0] = 0x81;
    header[1] = 127;
    header.writeBigUInt64BE(BigInt(data.length), 2);
  }
  socket.write(Buffer.concat([header, data]));
}
async function broadcast(snapshot) {
  const state = snapshot || await command("SNAPSHOT");
  for (const socket of sockets) send(socket, state);
  return state;
}
function json(res, status, payload) {
  res.writeHead(status, { "Content-Type": "application/json", "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "Content-Type" });
  res.end(JSON.stringify(payload));
}
async function seed() {
  for (const [side, price, quantity] of [["BUY", "175.38", 900], ["BUY", "175.36", 1200], ["BUY", "175.33", 1800], ["SELL", "175.46", 800], ["SELL", "175.49", 1200], ["SELL", "175.53", 1500]]) {
    await command(`ORDER ${side} ${price} ${quantity}`);
  }
}

function proxyFrontend(req, res) {
  const proxy = http.request({
    hostname: "127.0.0.1",
    port: frontendPort,
    path: req.url,
    method: req.method,
    headers: req.headers,
  }, (upstream) => {
    res.writeHead(upstream.statusCode || 502, upstream.headers);
    upstream.pipe(res);
  });
  proxy.on("error", () => {
    res.writeHead(503, { "Content-Type": "text/plain" });
    res.end("Odysseus dashboard is starting. Refresh in a moment.");
  });
  req.pipe(proxy);
}

const server = http.createServer(async (req, res) => {
  if (req.method === "OPTIONS") return json(res, 204, {});
  if (req.url === "/api/market/snapshot" && req.method === "GET") return json(res, 200, await command("SNAPSHOT"));
  const cancelMatch = req.url.match(/^\/api\/orders\/(\d+)$/);
  if (cancelMatch && req.method === "DELETE") {
    try {
      const result = await command(`CANCEL ${cancelMatch[1]}`);
      await broadcast(result.snapshot);
      return json(res, result.cancelled ? 200 : 404, result);
    } catch (error) { return json(res, 500, { detail: error.message }); }
  }
  if (req.url === "/api/orders" && req.method === "POST") {
    let body = ""; req.on("data", (part) => { body += part; });
    return req.on("end", async () => {
      try {
        const { side, price, quantity } = JSON.parse(body);
        if (!['buy', 'sell'].includes(side) || !(price > 0) || !(quantity > 0)) return json(res, 400, { detail: "Invalid order" });
        const result = await command(`ORDER ${side.toUpperCase()} ${Number(price).toFixed(2)} ${Math.trunc(quantity)}`);
        if (result.error) return json(res, 422, { detail: result.error });
        await broadcast(result.snapshot);
        json(res, 201, { status: "accepted", order_id: result.order_id, remaining: result.remaining, executed: result.executed, elapsed_ns: result.elapsed_ns, snapshot: result.snapshot });
      } catch (error) { json(res, 400, { detail: error.message }); }
    });
  }
  return proxyFrontend(req, res);
});
server.on("upgrade", async (req, socket) => {
  if (req.url !== "/ws/market") return socket.destroy();
  const key = req.headers["sec-websocket-key"];
  const accept = crypto.createHash("sha1").update(`${key}258EAFA5-E914-47DA-95CA-C5AB0DC85B11`).digest("base64");
  socket.write(`HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${accept}\r\n\r\n`);
  sockets.add(socket); send(socket, await command("SNAPSHOT"));
  socket.on("close", () => sockets.delete(socket)); socket.on("error", () => sockets.delete(socket));
});
seed().then(() => {
  setInterval(async () => {
    const snapshot = await command("SNAPSHOT");
    // Replenish whichever side has been consumed before emitting the next tick.
    const bid = snapshot.best_bid || 175.40;
    const ask = snapshot.best_ask || 175.46;
    if (snapshot.asks.length === 0) await command(`ORDER SELL ${(Number(bid) + 0.08).toFixed(2)} 400`);
    if (snapshot.bids.length === 0) await command(`ORDER BUY ${(Number(ask) - 0.08).toFixed(2)} 400`);
    const refreshed = await command("SNAPSHOT");
    const bestBid = refreshed.best_bid || 175.40;
    const bestAsk = refreshed.best_ask || 175.46;
    const side = Math.random() > 0.5 ? "BUY" : "SELL";
    const price = side === "BUY" ? bestAsk : bestBid;
    const tick = await command(`ORDER ${side} ${Number(price).toFixed(2)} ${[25, 50, 100][Math.floor(Math.random() * 3)]}`);
    await broadcast(tick.snapshot);
  }, 1250);
  const port = Number(process.env.PORT || 4173);
  server.listen(port, () => console.log(`Odysseus C++ gateway listening on http://localhost:${port}`));
});
