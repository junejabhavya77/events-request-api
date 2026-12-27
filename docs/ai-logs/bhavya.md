# AI Usage Log — Task 1 (Event Requests API)

**Author:** Bhavya Juneja  
**Repository:** `events-request-api`

## Summary of Meaningful AI Uses

### 1. Project Architecture & Phase Planning
* **What I asked:** Break down the Event Requests API requirements (Express, TypeScript, PostgreSQL in Docker, Prisma, Zod, JWT, Jest) into an incremental build plan.
* **Outcome:** Used the 6-phase plan to build, test, and commit step by step (Setup → Prisma Schema → Core & Auth → Pros & Event Requests → Tests → Docs).

### 2. Dependency Setup & Fixing Broken Package Versions (Rejected / Fixed Output)
* **What I asked:** Generate the `pnpm` setup and devDependency installation commands for TypeScript, Prisma, Express, and Jest on Windows.
* **What went wrong / what was fixed:**
  1. `pnpm init` added `packageManager` and `devEngines` fields that triggered Windows Application Control (`os error 4551`) when pnpm tried to switch versions. I replaced `package.json` manually to remove those fields and removed `"type": "module"` to avoid CommonJS/`ts-jest` conflicts.
  2. The initial unpinned `pnpm add -D typescript jest @types/jest ts-jest` command installed `typescript@7.1.2` and `jest@30.5.2`, causing peer dependency mismatches with `ts-jest@29`. I rejected that install, explicitly pinned `typescript@5`, `jest@29`, and `@types/jest@29`, and ran `pnpm approve-builds` so Prisma and esbuild could run their install scripts.
  3. Used `bcryptjs` instead of native `bcrypt` to avoid Windows C++ build-tool errors while keeping the same bcrypt hashing algorithm.

### 3. Prisma Data Model Design
* **What I asked:** Design the PostgreSQL schema for `User` (`CUSTOMER` | `PRO`), `ProProfile` (`services`, `hourlyRate`, `city`), and `EventRequest` (`OPEN` | `ACCEPTED`).
* **Outcome:** Reviewed `prisma/schema.prisma` (1-to-1 `User` ↔ `ProProfile` via `userId @unique`, and separate `CustomerRequests` / `ProAcceptedRequests` relations) and applied the initial migration against Docker PostgreSQL.

### 4. JWT Middleware, Role Guards, Zod Validation & Error Handler
* **What I asked:** Implement Express middleware for Zod validation, consistent `{ code, message, details }` error formatting, `authenticate`, and `requireRole`.
* **Outcome:** Verified how `express.json()`, route handlers, `asyncHandler`, and `errorHandler` run in sequence, and verified `/health` and `/auth/signup` (including duplicate email `409`) via `curl`.

### 5. Preventing Double-Accept Race Conditions
* **What I asked:** How to guarantee an event request can only be accepted once and return `409 Conflict` on a second accept.
* **Outcome:** Avoided a separate read-then-write check in JavaScript (`findUnique` then `update`), which fails under simultaneous requests. Used a single atomic conditional update (`prisma.eventRequest.updateMany({ where: { id, status: "OPEN" }, ... })`) so PostgreSQL's row lock guarantees only one pro gets `count === 1` (`200`) and any second or concurrent pro gets `count === 0` (`409`).

### 6. Automated Tests, OpenAPI Spec & Bruno Collection
* **What I asked:** Write Jest + Supertest integration tests covering all status codes and edge cases, plus `docs/openapi.yaml` and a Bruno collection.
* **Outcome:** Verified all 11 tests pass in one command (`pnpm test`), including a `Promise.all` concurrent double-accept test confirming one `200` and one `409`.

---

## Reflection

Building the project in small, verified phases (`pnpm build`, `curl`, and `pnpm test`) made it much easier to understand how Express middleware, Zod schemas, Prisma queries, and JWT verification fit together. The most useful lesson was seeing why AI-generated setup commands still need manual verification—resolving the Windows `pnpm` version-switch block, pinning compatible TypeScript/Jest versions, and understanding *why* atomic database updates prevent race conditions mattered far more than just pasting code.
