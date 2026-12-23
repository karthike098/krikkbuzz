# Krikbuzz Live — AI-Powered Live Cricket Match Centre

Full-stack live cricket platform powered by **React 19**, **Express + WebSocket (`ws`)**, **PostgreSQL (Drizzle ORM)**, **JWT & Firebase Authentication**, and **Google Gemini API (`@google/genai`)**.

## Stack & Architecture

- **Frontend (`src/`)**: React 19, Vite, Tailwind CSS v4, Lucide Icons, TypeScript.
- **Backend (`server.ts`, `src/lib/*`)**: Express HTTP API + WebSocket server (`/ws`) on port `3000`.
- **Database (`src/db/*`)**: PostgreSQL with Drizzle ORM (`users`, `matches`, `balls`, `predictions`, `chat_messages`).
- **Real-Time Bus (`src/lib/realtime.ts`)**: Room-isolated WebSocket hub with sequence-based missed-ball replay (`?matchId=demo&since=:seq`), structured so a Redis pub/sub adapter can be plugged in via `REDIS_URL` for multi-instance horizontal scaling.
- **AI Features (`src/lib/gemini.ts`)**:
  - Async single-line ball commentary (never blocks live WebSocket broadcasts).
  - Real-time fan chat moderation (blocks abusive/hateful/spam messages).
  - Grounded **Ask the Match** Q&A answering strictly from stored PostgreSQL match data.

## API Endpoints

| Method | Path | Auth | Description |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/health` | Public | Server health status |
| `POST` | `/api/auth/signup` | Public | Register a new Fan account (returns JWT) |
| `POST` | `/api/auth/login` | Public | Login with email/password (returns JWT) |
| `POST` | `/api/auth/claim-admin` | First-run only | One-time bootstrap for admin password when `ADMIN_PASSWORD` is unset |
| `GET` | `/api/matches` | Public | List all matches with live scoreboard metrics |
| `GET` | `/api/matches/:id` | Optional | Detailed match state with batting/bowling scorecards |
| `GET` | `/api/matches/:id/balls?since=:seq` | Public | Fetch missed balls ordered by ascending sequence number |
| `WS` | `/ws?matchId=demo&since=:seq` | Public | Real-time ball broadcast + replay + presence + chat |
| `POST` | `/api/matches/:id/predictions` | Auth | Predict next over runs (`0-5`, `6-10`, `11+`), locked on over start |
| `GET` | `/api/matches/:id/leaderboard` | Public | Live PostgreSQL-backed leaderboard rankings |
| `POST` | `/api/matches/:id/chat` | Auth | Rate-limited (5 msgs / 10s), AI-moderated fan chat |
| `DELETE` | `/api/matches/:id/chat/:msgId` | Admin | Moderate and remove chat messages |
| `POST` | `/api/matches/:id/ask` | Public | Ask the Match grounded strictly in stored DB data |
| `POST` | `/api/matches/:id/simulate` | Admin | `start`, `stop`, `ball` (optional custom event), or `reset` |
| `GET` | `/api/admin/overview` | Admin | Users, matches, stats, and recent chat monitor |

## Environment Variables

Copy `.env.example` and configure:

- `GEMINI_API_KEY`: Gemini API key for commentary, moderation, and Ask the Match.
- `SQL_HOST`, `SQL_USER`, `SQL_PASSWORD`, `SQL_DB_NAME`: PostgreSQL runtime credentials.
- `SQL_ADMIN_USER`, `SQL_ADMIN_PASSWORD`: PostgreSQL schema push credentials.
- `ADMIN_EMAIL` (optional): Email granted Admin privileges on Google Sign-In.
- `ADMIN_PASSWORD` (optional): Password-based Admin override.
- `REDIS_URL` (optional): For horizontal multi-instance WebSocket scaling.

## Install & Run

```bash
npm install
npx drizzle-kit push --config=src/db/drizzle.config.ts --force
npm run dev
```

For production:

```bash
npm run build
NODE_ENV=production npm start
```

## Verification & Testing Checklist

1. `GET /api/health` returns `{ status: "ok" }`.
2. Sign up as a Fan via `POST /api/auth/signup` and verify `role === "fan"` and JWT is issued.
3. Verify `POST /api/matches/demo/simulate` returns `401` without auth and `403` for Fan users.
4. Connect two browser tabs to `/ws?matchId=demo&since=0`; verify balls arrive every 3 seconds in strictly ascending `seq` order with no duplicates.
5. Submit a prediction for the next over; wait for over completion and verify points (`10` exact / `3` adjacent) update in PostgreSQL and on the Leaderboard.
6. Send 6 rapid chat messages within 10s; confirm the 6th returns HTTP `429`.
7. Send an abusive message in chat; confirm Gemini moderation rejects it with HTTP `400`.
8. Query `Ask the Match` on `demo` (`Who is the top scorer?`) and on `nz-pak-odi` (0 balls); confirm answers strictly match stored DB data.
