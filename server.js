// ---- Multiplayer Snake Server ----
// Authoritative real-time server: it owns the game state, runs the game loop,
// and broadcasts the board to every connected browser several times a second.
//
// Mode: online shared arena, "last snake standing wins".

const http = require("http");
const path = require("path");
const express = require("express");
const { WebSocketServer } = require("ws");

const app = express();
// Serve the static client (index.html, style.css, game.js) from this folder.
app.use(express.static(__dirname));

const server = http.createServer(app);
const wss = new WebSocketServer({ server });

// ---- Game configuration ----
const GRID = 24;          // cells per row/column
const TICK_MS = 120;      // server tick = snake move speed (~8/sec)
const FOOD_COUNT = 4;     // food items on the board at once
const START_LEN = 3;      // starting snake length
const ROUNDOVER_MS = 4500; // pause between rounds
const COLORS = [
  "#4ade80", "#60a5fa", "#f472b6", "#fbbf24",
  "#a78bfa", "#fb7185", "#34d399", "#fb923c",
];

const DIRS = {
  up: { x: 0, y: -1 },
  down: { x: 0, y: 1 },
  left: { x: -1, y: 0 },
  right: { x: 1, y: 0 },
};

// ---- Game state ----
const players = new Map(); // id -> player
let food = [];
let state = "waiting";     // waiting | countdown | playing | roundover
let countdown = 0;
let roundOver = null;      // { name } | null
let nextId = 1;
let playerNum = 0;

const usedColors = new Set();
function pickColor() {
  for (const c of COLORS) if (!usedColors.has(c)) { usedColors.add(c); return c; }
  return COLORS[Math.floor(Math.random() * COLORS.length)];
}

const key = (x, y) => x + "," + y;

function occupiedByAny(cell) {
  for (const p of players.values()) {
    for (const s of p.snake) if (s.x === cell.x && s.y === cell.y) return true;
  }
  return false;
}

function spawnFood() {
  for (let i = 0; i < 300; i++) {
    const c = { x: Math.floor(Math.random() * GRID), y: Math.floor(Math.random() * GRID) };
    const onFood = food.some((f) => f.x === c.x && f.y === c.y);
    if (!occupiedByAny(c) && !onFood) { food.push(c); return; }
  }
}

function randDir() {
  const keys = Object.keys(DIRS);
  return DIRS[keys[Math.floor(Math.random() * keys.length)]];
}

function spawnSpot() {
  for (let attempt = 0; attempt < 300; attempt++) {
    const dir = randDir();
    const hx = 4 + Math.floor(Math.random() * (GRID - 8));
    const hy = 4 + Math.floor(Math.random() * (GRID - 8));
    const snake = [];
    let ok = true;
    for (let i = 0; i < START_LEN; i++) {
      const c = { x: hx - dir.x * i, y: hy - dir.y * i };
      if (occupiedByAny(c)) { ok = false; break; }
      snake.push(c);
    }
    if (ok) return { snake, dir };
  }
  return { snake: [{ x: 2, y: 2 }, { x: 1, y: 2 }, { x: 0, y: 2 }], dir: DIRS.right };
}

function resetBoard() {
  food = [];
  for (const p of players.values()) { p.snake = []; p.alive = false; p.score = 0; p.pendingDir = null; }
  for (const p of players.values()) {
    const spot = spawnSpot();
    p.snake = spot.snake;
    p.dir = spot.dir;
    p.alive = true;
  }
  for (let i = 0; i < FOOD_COUNT; i++) spawnFood();
}

// ---- Round flow ----
function maybeStart() {
  if (state === "waiting" && players.size >= 2) startCountdown();
}

function startCountdown() {
  state = "countdown";
  countdown = 3;
  roundOver = null;
  resetBoard();
  broadcast();
  const iv = setInterval(() => {
    countdown--;
    if (countdown <= 0) {
      clearInterval(iv);
      state = "playing";
      broadcast();
    } else {
      broadcast();
    }
  }, 1000);
}

function endRound(winner) {
  state = "roundover";
  if (winner) { winner.wins += 1; roundOver = { name: winner.name }; }
  else roundOver = { name: null };
  broadcast();
  setTimeout(() => {
    if (players.size >= 2) startCountdown();
    else { state = "waiting"; roundOver = null; broadcast(); }
  }, ROUNDOVER_MS);
}

// ---- Core tick ----
function tick() {
  if (state !== "playing") return;
  const alive = [...players.values()].filter((p) => p.alive);

  // Apply queued direction (block instant 180° reversals)
  for (const p of alive) {
    const d = p.pendingDir;
    if (d && !(d.x === -p.dir.x && d.y === -p.dir.y)) p.dir = d;
    p.pendingDir = null;
  }

  // Compute new heads
  const newHeads = new Map();
  for (const p of alive) {
    const h = p.snake[0];
    newHeads.set(p.id, { x: h.x + p.dir.x, y: h.y + p.dir.y });
  }

  // Who grows this tick (head lands on food)
  const grow = new Map();
  for (const p of alive) {
    const nh = newHeads.get(p.id);
    grow.set(p.id, food.some((f) => f.x === nh.x && f.y === nh.y));
  }

  // Occupied cells = all bodies, minus each snake's tail if it will move
  const occupied = new Set();
  for (const p of alive) {
    const end = grow.get(p.id) ? p.snake.length : p.snake.length - 1;
    for (let i = 0; i < end; i++) occupied.add(key(p.snake[i].x, p.snake[i].y));
  }

  // Head-to-head detection
  const headCount = new Map();
  for (const p of alive) {
    const k = key(newHeads.get(p.id).x, newHeads.get(p.id).y);
    headCount.set(k, (headCount.get(k) || 0) + 1);
  }

  // Deaths
  const dead = new Set();
  for (const p of alive) {
    const nh = newHeads.get(p.id);
    const k = key(nh.x, nh.y);
    if (nh.x < 0 || nh.x >= GRID || nh.y < 0 || nh.y >= GRID) dead.add(p.id);
    else if (occupied.has(k)) dead.add(p.id);
    else if (headCount.get(k) > 1) dead.add(p.id);
  }

  // Apply movement
  for (const p of alive) {
    if (dead.has(p.id)) { p.alive = false; continue; }
    const nh = newHeads.get(p.id);
    p.snake.unshift(nh);
    if (grow.get(p.id)) {
      p.score += 1;
      food = food.filter((f) => !(f.x === nh.x && f.y === nh.y));
      spawnFood();
    } else {
      p.snake.pop();
    }
  }

  // Round end: 1 or 0 snakes left
  const survivors = [...players.values()].filter((p) => p.alive);
  if (survivors.length <= 1) endRound(survivors[0]);
  else broadcast();
}

setInterval(tick, TICK_MS);

// ---- Networking ----
function stateForClient() {
  return JSON.stringify({
    type: "state",
    state,
    countdown,
    roundOver,
    food,
    players: [...players.values()].map((p) => ({
      id: p.id,
      name: p.name,
      color: p.color,
      snake: p.snake,
      alive: p.alive,
      score: p.score,
      wins: p.wins,
    })),
  });
}

function broadcast() {
  const msg = stateForClient();
  for (const p of players.values()) {
    if (p.ws.readyState === 1) p.ws.send(msg);
  }
}

wss.on("connection", (ws) => {
  const id = nextId++;
  playerNum++;
  const player = {
    id, ws,
    name: "Player " + playerNum,
    color: pickColor(),
    snake: [], dir: DIRS.right, pendingDir: null,
    alive: false, score: 0, wins: 0,
  };
  players.set(id, player);

  ws.send(JSON.stringify({ type: "init", id, grid: GRID }));
  broadcast();
  maybeStart();

  ws.on("message", (raw) => {
    let msg;
    try { msg = JSON.parse(raw); } catch { return; }
    if (msg.type === "name" && typeof msg.name === "string") {
      player.name = msg.name.trim().slice(0, 16) || player.name;
      broadcast();
    } else if (msg.type === "dir") {
      const d = DIRS[msg.dir];
      if (d) player.pendingDir = d;
    }
  });

  ws.on("close", () => {
    usedColors.delete(player.color);
    players.delete(id);
    // If a round is running and this drop leaves <=1 alive, end it.
    if (state === "playing") {
      const survivors = [...players.values()].filter((p) => p.alive);
      if (survivors.length <= 1) endRound(survivors[0]);
    }
    if (players.size < 2 && state === "waiting") broadcast();
    else broadcast();
  });
});

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => console.log("Snake server listening on port " + PORT));
