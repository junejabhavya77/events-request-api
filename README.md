# Event Requests API (Task 1)

A REST API built with **Express, TypeScript, PostgreSQL (Docker), Prisma, Zod, bcryptjs, JWT, and Jest/Supertest** where customers post event requests and pros accept them.

## Live Deployment (Render)

* **Base URL:** `https://events-request-api.onrender.com`
* **Health Check:** [https://events-request-api.onrender.com/health](https://events-request-api.onrender.com/health)
* **Note:** Hosted on Render's free tier—the first request after 15 minutes of inactivity may take 30–50 seconds to wake up.
## Quick Start (3 Commands with Docker)

> Prerequisites: Docker Desktop, Node.js, and `pnpm`.

1. **Create `.env` from the example file:**
   ```bash
   cp .env.example .env
   ```
   *(Windows CMD: `copy .env.example .env`)*

2. **Start PostgreSQL in Docker:**
   ```bash
   docker compose up -d
   ```

3. **Install dependencies, apply migrations, and start the server:**
   ```bash
   pnpm install && pnpm prisma migrate deploy && pnpm dev
   ```

The API will be live at **`http://localhost:3000`**.

## Run Automated Tests (1 Command)

Make sure Docker PostgreSQL is running, then run:

```bash
pnpm test
```

This runs 11 Jest + Supertest integration tests covering health, signup/login, Zod validation (`400`), missing/invalid JWT (`401`), role guards (`403`), pagination, missing resources (`404`), and sequential + concurrent double-accept (`409`).

## API Endpoints

| Method | Endpoint | Auth / Role | Description |
|---|---|---|---|
| `GET` | `/health` | Public | Health check |
| `POST` | `/auth/signup` | Public | Register a `CUSTOMER` or `PRO` |
| `POST` | `/auth/login` | Public | Log in and receive a JWT |
| `GET` | `/auth/me` | Any logged-in user | Get current user profile |
| `POST` | `/pros` | `PRO` only | Create pro profile (`services`, `hourlyRate`, `city`) |
| `PATCH` | `/pros/me` | `PRO` only | Update own pro profile |
| `GET` | `/pros` | Any logged-in user | List pros (`page`, `limit`, `city`, `service`) |
| `GET` | `/pros/:id` | Any logged-in user | Get single pro profile |
| `POST` | `/event-requests` | `CUSTOMER` only | Create an event request |
| `GET` | `/event-requests` | Any logged-in user | List event requests (`page`, `limit`, `status`, `city`, `service`) |
| `GET` | `/event-requests/:id` | Any logged-in user | Get single event request |
| `POST` | `/event-requests/:id/accept` | `PRO` only | Atomically accept an `OPEN` request (`409` if already accepted) |

## Consistent Error Format

Every error returns:

```json
{
  "code": "ERROR_CODE",
  "message": "Human-readable explanation",
  "details": null
}
```

## Key Design Decisions

* **JWT Verification (`src/middleware/auth.ts`):** Tokens are signed with `JWT_SECRET` using HS256 (`expiresIn: "7d"`). Protected routes extract `Authorization: Bearer <token>`, verify the signature and expiration with `jwt.verify`, attach `{ userId, role }` to `req.user`, and enforce role access via `requireRole(...)`.
* **Preventing Double-Accept (`src/routes/eventRequests.ts`):** Instead of a read-then-write check in JavaScript (which allows race conditions), `POST /event-requests/:id/accept` runs a single atomic conditional update: `prisma.eventRequest.updateMany({ where: { id, status: "OPEN" }, data: { status: "ACCEPTED", acceptedByProId, acceptedAt } })`. PostgreSQL row-level locking guarantees only one pro gets `count === 1` (`200 OK`) while any second or concurrent pro gets `count === 0` (`409 Conflict`).

## Documentation & API Client

* **OpenAPI Spec:** `docs/openapi.yaml`
* **Bruno Collection:** `bruno/` (open folder in Bruno and select the `Local` or `Render` environment)
* **AI Log & Reflection:** `docs/ai-logs/bhavya.md`
