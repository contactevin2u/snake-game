# 🐍 Multiplayer Snake

Online, real-time multiplayer Snake. Everyone who opens the link joins the
**same shared arena**. Last snake standing wins the round; wins are tracked
on a live leaderboard.

Built with plain HTML/CSS/JS on the client and a small Node.js
(Express + WebSocket) authoritative server.

## Play locally

```bash
npm install
npm start
# then open http://localhost:3000 in two browser tabs to play against yourself
```

## Controls

- **Arrow keys** or **WASD** — steer your snake
- Crash into a wall, another snake, or yourself and you're out for the round

## Deploy (Render — Web Service)

This needs a running server, so deploy it as a **Web Service** (not a static site):

- **Build Command:** `npm install`
- **Start Command:** `node server.js`

Render provides the `PORT` automatically; the server reads `process.env.PORT`.

## Files

- `server.js` — authoritative game server (game loop + WebSocket sync)
- `package.json` — dependencies and start script
- `index.html` — page markup
- `style.css` — styling
- `game.js` — client (draws server state, sends input)
