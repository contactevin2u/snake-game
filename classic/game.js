// ---- Snake Game ----
// A classic grid-based Snake built on the HTML canvas.

const canvas = document.getElementById("board");
const ctx = canvas.getContext("2d");

const scoreEl = document.getElementById("score");
const bestEl = document.getElementById("best");
const overlay = document.getElementById("overlay");
const overlayTitle = document.getElementById("overlay-title");
const overlayText = document.getElementById("overlay-text");
const startBtn = document.getElementById("start-btn");

const GRID = 20;                       // number of cells per row/column
const CELL = canvas.width / GRID;      // pixel size of one cell
const SPEED = 8;                       // moves per second

let snake, direction, nextDirection, food, score, best, running, paused, lastTick;

best = Number(localStorage.getItem("snake-best") || 0);
bestEl.textContent = best;

function resetState() {
  snake = [
    { x: 8, y: 10 },
    { x: 7, y: 10 },
    { x: 6, y: 10 },
  ];
  direction = { x: 1, y: 0 };
  nextDirection = { x: 1, y: 0 };
  score = 0;
  scoreEl.textContent = score;
  placeFood();
  paused = false;
  lastTick = 0;
}

function placeFood() {
  while (true) {
    const candidate = {
      x: Math.floor(Math.random() * GRID),
      y: Math.floor(Math.random() * GRID),
    };
    const onSnake = snake.some((s) => s.x === candidate.x && s.y === candidate.y);
    if (!onSnake) {
      food = candidate;
      return;
    }
  }
}

function startGame() {
  resetState();
  running = true;
  overlay.classList.add("hidden");
  requestAnimationFrame(loop);
}

function gameOver() {
  running = false;
  if (score > best) {
    best = score;
    localStorage.setItem("snake-best", String(best));
    bestEl.textContent = best;
  }
  overlayTitle.textContent = "Game Over";
  overlayText.textContent = `You scored ${score}. Press start to try again.`;
  startBtn.textContent = "Play Again";
  overlay.classList.remove("hidden");
}

function loop(timestamp) {
  if (!running) return;
  requestAnimationFrame(loop);

  if (paused) return;
  if (timestamp - lastTick < 1000 / SPEED) return;
  lastTick = timestamp;

  update();
  draw();
}

function update() {
  direction = nextDirection;
  const head = { x: snake[0].x + direction.x, y: snake[0].y + direction.y };

  // Wall collision
  if (head.x < 0 || head.x >= GRID || head.y < 0 || head.y >= GRID) {
    return gameOver();
  }

  // Self collision
  if (snake.some((s) => s.x === head.x && s.y === head.y)) {
    return gameOver();
  }

  snake.unshift(head);

  // Eat food
  if (head.x === food.x && head.y === food.y) {
    score += 10;
    scoreEl.textContent = score;
    placeFood();
  } else {
    snake.pop();
  }
}

function draw() {
  // Background
  ctx.fillStyle = "#0b1017";
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  // Food
  drawCell(food.x, food.y, "#f87171");

  // Snake
  snake.forEach((seg, i) => {
    drawCell(seg.x, seg.y, i === 0 ? "#4ade80" : "#22c55e");
  });
}

function drawCell(x, y, color) {
  ctx.fillStyle = color;
  ctx.fillRect(x * CELL + 1, y * CELL + 1, CELL - 2, CELL - 2);
}

// ---- Input ----
document.addEventListener("keydown", (e) => {
  const key = e.key.toLowerCase();

  if (key === " ") {
    if (running) paused = !paused;
    return;
  }

  const moves = {
    arrowup: { x: 0, y: -1 },
    w: { x: 0, y: -1 },
    arrowdown: { x: 0, y: 1 },
    s: { x: 0, y: 1 },
    arrowleft: { x: -1, y: 0 },
    a: { x: -1, y: 0 },
    arrowright: { x: 1, y: 0 },
    d: { x: 1, y: 0 },
  };

  const move = moves[key];
  if (!move) return;

  // Prevent reversing directly into yourself
  if (move.x === -direction.x && move.y === -direction.y) return;
  nextDirection = move;
});

startBtn.addEventListener("click", startGame);
