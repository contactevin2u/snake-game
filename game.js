// ---- Multiplayer Snake Client ----
// The server owns the game. This client just:
//   1) sends the player's steering input, and
//   2) draws whatever board the server broadcasts.

const canvas = document.getElementById("board");
const ctx = canvas.getContext("2d");
const statusEl = document.getElementById("status");
const overlay = document.getElementById("overlay");
const overlayTitle = document.getElementById("overlay-title");
const overlayText = document.getElementById("overlay-text");
const leaderboardEl = document.getElementById("leaderboard");

let myId = null;
let grid = 24;
let cell = canvas.width / grid;
let latest = null; // last state from server

// Ask for a display name once, remember it.
let name = localStorage.getItem("snake-name");
if (!name) {
  name = (prompt("Enter your name:", "Player") || "").trim().slice(0, 16);
  if (name) localStorage.setItem("snake-name", name);
}

// ---- Connect ----
const proto = location.protocol === "https:" ? "wss" : "ws";
let ws;

function connect() {
  ws = new WebSocket(`${proto}://${location.host}`);

  ws.addEventListener("open", () => {
    statusEl.textContent = "Connected";
    if (name) ws.send(JSON.stringify({ type: "name", name }));
  });

  ws.addEventListener("message", (ev) => {
    const msg = JSON.parse(ev.data);
    if (msg.type === "init") {
      myId = msg.id;
      grid = msg.grid;
      cell = canvas.width / grid;
    } else if (msg.type === "state") {
      latest = msg;
      render();
    }
  });

  ws.addEventListener("close", () => {
    statusEl.textContent = "Disconnected — reconnecting…";
    setTimeout(connect, 1500);
  });

  ws.addEventListener("error", () => ws.close());
}
connect();

// ---- Input ----
const KEYMAP = {
  arrowup: "up", w: "up",
  arrowdown: "down", s: "down",
  arrowleft: "left", a: "left",
  arrowright: "right", d: "right",
};

document.addEventListener("keydown", (e) => {
  const dir = KEYMAP[e.key.toLowerCase()];
  if (!dir) return;
  e.preventDefault();
  if (ws && ws.readyState === 1) ws.send(JSON.stringify({ type: "dir", dir }));
});

// ---- Rendering ----
function drawCell(x, y, color) {
  ctx.fillStyle = color;
  ctx.fillRect(x * cell + 1, y * cell + 1, cell - 2, cell - 2);
}

function render() {
  // Background
  ctx.fillStyle = "#0b1017";
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  // Subtle grid
  ctx.strokeStyle = "rgba(255,255,255,0.03)";
  for (let i = 1; i < grid; i++) {
    ctx.beginPath(); ctx.moveTo(i * cell, 0); ctx.lineTo(i * cell, canvas.height); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(0, i * cell); ctx.lineTo(canvas.width, i * cell); ctx.stroke();
  }

  if (!latest) return;

  // Food
  for (const f of latest.food) drawCell(f.x, f.y, "#f87171");

  // Snakes
  for (const p of latest.players) {
    if (!p.snake || p.snake.length === 0) continue;
    const dim = p.alive ? p.color : fade(p.color);
    p.snake.forEach((seg, i) => {
      drawCell(seg.x, seg.y, i === 0 ? lighten(dim) : dim);
    });
    // Outline your own snake's head
    if (p.id === myId && p.alive) {
      const h = p.snake[0];
      ctx.strokeStyle = "#ffffff";
      ctx.lineWidth = 2;
      ctx.strokeRect(h.x * cell + 1, h.y * cell + 1, cell - 2, cell - 2);
    }
  }

  updateOverlay();
  updateLeaderboard();
}

function updateOverlay() {
  const me = latest.players.find((p) => p.id === myId);
  let title = "", text = "", show = true;

  if (latest.state === "waiting") {
    title = "Waiting for players…";
    text = "Need at least 2 players. Share the link!";
  } else if (latest.state === "countdown") {
    title = String(latest.countdown);
    text = "Get ready!";
  } else if (latest.state === "roundover") {
    title = latest.roundOver && latest.roundOver.name
      ? `🏆 ${latest.roundOver.name} wins!`
      : "Round over — draw!";
    text = "Next round starting…";
  } else if (latest.state === "playing") {
    if (me && !me.alive) {
      title = "💀 You died";
      text = "Spectating until the round ends…";
    } else {
      show = false; // playing and alive — clear view
    }
  }

  overlay.classList.toggle("hidden", !show);
  overlayTitle.textContent = title;
  overlayText.textContent = text;
}

function updateLeaderboard() {
  const sorted = [...latest.players].sort(
    (a, b) => b.wins - a.wins || b.score - a.score
  );
  leaderboardEl.innerHTML = "";
  for (const p of sorted) {
    const li = document.createElement("li");
    li.className = "lb-row" + (p.id === myId ? " me" : "") + (p.alive ? "" : " out");
    li.innerHTML = `
      <span class="dot" style="background:${p.color}"></span>
      <span class="lb-name">${escapeHtml(p.name)}${p.id === myId ? " (you)" : ""}</span>
      <span class="lb-wins">🏆 ${p.wins}</span>
      <span class="lb-score">${p.score}</span>`;
    leaderboardEl.appendChild(li);
  }
}

// ---- Small helpers ----
function fade(hex) {
  const { r, g, b } = hexToRgb(hex);
  return `rgba(${r},${g},${b},0.28)`;
}
function lighten(color) {
  if (color.startsWith("rgba")) return color;
  const { r, g, b } = hexToRgb(color);
  const l = (v) => Math.min(255, Math.round(v + (255 - v) * 0.35));
  return `rgb(${l(r)},${l(g)},${l(b)})`;
}
function hexToRgb(hex) {
  const h = hex.replace("#", "");
  return {
    r: parseInt(h.slice(0, 2), 16),
    g: parseInt(h.slice(2, 4), 16),
    b: parseInt(h.slice(4, 6), 16),
  };
}
function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, (c) =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])
  );
}
