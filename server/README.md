# Sahulat Super-App Backend (`server/`)

> Saylani IT FemHack 2026 (`MWAD-F`) — Production-grade MERN + Socket.IO backend for **Sahulat**, a Pakistani everyday services super-app (Home Services, Health, Bills & Top-ups, Education) with strict server-side RBAC, immutable booking history, idempotent Sahulat Wallet payments, real-time notifications, bilingual Urdu/English AI assistant, and admin analytics.

---

## Architecture Diagram

```mermaid
flowchart TB
    Client["React + Vite Client / Postman / QR Scanner"]
    SocketClient["Socket.IO Client (JWT Handshake)"]

    subgraph Server["Sahulat Node.js + Express Server"]
        MW["Security & Auth Middlewares\n(Helmet, CORS, RateLimit, requireAuth, requireRole, Ownership)"]
        Ctrl["Controllers & Routes\n(Auth, Providers, Bookings, Wallet, Notifications, AI, Admin, Public)"]
        Svc["Domain Services\n(Booking State Machine, Idempotent Wallet, Tracking Counter, AI Assistant, Notifications)"]
        SocketSrv["Socket.IO Server\nRooms: user:<id>, role:providers, role:admins, booking:<id>"]
        Upload["Multer + Cloudinary / Local Disk Fallback"]
    end

    DB[("MongoDB\nUsers, ProviderProfiles, Services,\nAvailability, Bookings (Immutable History),\nWallets, Payments, IdempotencyRecords,\nNotifications, Reviews, Counters")]
    ExtAI["OpenAI / Gemini API\n(Optional, falls back to deterministic bilingual DB engine)"]
    Cloud["Cloudinary CDN\n(Optional, falls back to /uploads)"]

    Client -->|REST JSON + Idempotency-Key| MW
    SocketClient -->|auth.token JWT| SocketSrv
    MW --> Ctrl --> Svc
    Svc --> DB
    Svc -->|Emit Events| SocketSrv
    Ctrl --> Upload --> Cloud
    Svc --> ExtAI
```

---

## Folder Structure

```text
server/
├── config/          # env.js, db.js (Atlas DNS + replica-set transaction detection), cloudinary.js
├── controllers/     # Thin HTTP handlers for auth, services, providers, bookings, wallet, notifications, ai, admin, public
├── middlewares/     # requireAuth, optionalAuth, requireRole, isAdmin, isBookingParticipant, isProviderOwner, Multer upload, errorHandler
├── models/          # Mongoose schemas with immutable statusHistory guards & partial unique slot indexes
├── postman/         # Sahulat_API.postman_collection.json
├── routes/          # Express 5 routers mounted under /api/*
├── seed/            # Idempotent Sahulat Data Pack seeder (seed.js) + seed/data/*
├── services/        # Business logic (booking state machine, atomic wallet + idempotency, tracking counters, notifications, AI, Cloudinary)
├── sockets/         # Socket.IO JWT handshake auth & room broadcasting
├── tests/           # End-to-end automated integration test suite (node:test + supertest + socket.io-client)
├── uploads/         # Local storage fallback when Cloudinary credentials are not configured
├── utils/           # CSV export builder (formula-safe) & validators
├── app.js           # Express application setup
├── server.js        # HTTP + Socket.IO server entry point
└── .env.example     # Environment variable template
```

---

## Setup & Running Locally

1. **Install dependencies**:
   ```bash
   cd server
   npm install
   ```

2. **Configure environment variables**:
   ```bash
   cp .env.example .env
   ```
   Key variables in `.env`:
   - `MONGO_URI`: MongoDB connection string
   - `JWT_SECRET`: Strong signing key for REST & Socket.IO JWTs
   - `ADMIN_INVITE_CODE`: Required server-side secret for `role: "Admin"` registration
   - `CLOUDINARY_*` (optional): Falls back cleanly to local `server/uploads/` if omitted
   - `OPENAI_API_KEY` / `GEMINI_API_KEY` (optional): Falls back cleanly to deterministic bilingual DB + policy engine if omitted

3. **Seed the Sahulat Data Pack (idempotent)**:
   ```bash
   npm run seed
   ```
   Or reset and re-seed from scratch:
   ```bash
   npm run seed:reset
   ```
   This seeds all **17 services**, **1,200 customers**, **180 providers**, **3,166 availability slots**, **8,073 historical bookings**, **5,088 payments**, **2,274 reviews**, demo tracking booking **`SH-2026-0001`**, and 3 demo accounts:

   | Role | Email | Password | Notes |
   |---|---|---|---|
   | **Customer** | `customer@sahulat.pk` | `Customer@123` | Pre-loaded with **PKR 25,000** Sahulat Wallet |
   | **Provider** | `provider@sahulat.pk` | `Provider@123` | Verified `AC Repair` provider (`DHA, Clifton, PECHS`) |
   | **Admin** | `admin@sahulat.pk` | `Admin@123` | Full marketplace & analytics access |

4. **Start the server**:
   ```bash
   npm run dev   # development with nodemon
   npm start     # production
   ```

5. **Run automated tests**:
   ```bash
   npm test
   ```

---

## Core Engineering Guarantees

- **Strict Server-Side RBAC & Ownership**: Every protected route enforces `requireAuth` + `requireRole(...)` + `isBookingParticipant` / `isProviderOwner` / `isAdmin`. Admin registration rejects invalid or missing `inviteCode` with `403`.
- **Double-Booking Prevention**: `POST /api/bookings` atomically locks `ProviderAvailability` slots and enforces a MongoDB unique partial index on `{ provider, scheduledDate, scheduledSlot }` for active bookings (`409 Conflict` on collision).
- **Immutable `statusHistory`**: Mongoose `post('init')`, `pre('save')`, and query middleware (`updateOne`, `findOneAndUpdate`, `updateMany`) block any modification, replacement, or deletion of existing `statusHistory` entries.
- **Idempotent Atomic Wallet Payments**: `POST /api/bookings/:id/pay` requires `Idempotency-Key`, stores `(userId, idempotencyKey)` with a SHA-256 request hash, replays identical requests (`200 OK`, `X-Idempotent-Replay: true`) without double-charging, rejects payload mismatches with `409 Conflict`, and deducts wallet balance atomically (`balance >= amount`).
- **Real-Time Socket.IO + Persistent Notifications**: JWT-verified sockets join `user:<userId>`, `role:providers`, and `role:admins`; events `booking:new_job`, `booking:status_updated`, `wallet:payment_received`, and `provider:verification_updated` are persisted in MongoDB and pushed live.

---

## Key API Endpoints

| Area | Method & Path | Auth / Role | Purpose |
|---|---|---|---|
| Auth | `POST /api/auth/register` | Public (Admin needs `inviteCode`) | Register Customer, Provider, or Admin |
| Auth | `POST /api/auth/login` | Public | Login & issue `{ userId, role }` JWT |
| Auth | `GET /api/auth/me` | Authenticated | Profile + wallet summary |
| Services | `GET /api/services` | Public | List 17 Sahulat services & PKR ranges |
| Providers | `POST /api/providers/apply` | `Provider` | Submit profile + Multer docs (Cloudinary/local) |
| Providers | `GET /api/providers` | Public | Search/filter providers with `isVerified` badge |
| Providers | `GET /api/providers/:id` | Public | Provider profile, open slots & reviews |
| Providers | `POST /api/providers/:id/availability` | Owner / `Admin` | Publish provider calendar slots |
| Bookings | `POST /api/bookings` | `Customer` | Create booking (`SH-2026-XXXX`) with slot validation |
| Bookings | `GET /api/bookings` | Authenticated | List role-scoped bookings |
| Bookings | `GET /api/bookings/:id` | Participant / `Admin` | Booking details + immutable `statusHistory` |
| Bookings | `PATCH /api/bookings/:id/status` | Participant / `Admin` | State-machine status transition + Socket event |
| Bookings | `POST /api/bookings/:id/pay` | Customer / `Admin` | Idempotent Sahulat Wallet payment + QR receipt |
| Bookings | `GET /api/bookings/:id/receipt` | Participant / `Admin` | Fetch itemized digital receipt + QR code |
| Bookings | `POST /api/bookings/:id/review` | Booking `Customer` | Rate (1-5) after `Completed`, updates provider avg |
| Wallet | `GET /api/wallet` | Authenticated | Balance & PKR ledger transactions |
| Wallet | `POST /api/wallet/topup` | Authenticated | Simulated wallet top-up |
| Notifications | `GET /api/notifications` | Authenticated | List notifications + `unreadCount` |
| Notifications | `PATCH /api/notifications/:id/read` | Owner | Mark notification read |
| Notifications | `PATCH /api/notifications/read-all` | Authenticated | Mark all notifications read |
| AI Assistant | `POST /api/ai/chat` | Optional Auth | Bilingual EN/UR assistant (policies + live DB) |
| Admin | `PATCH /api/admin/providers/:id/verify` | `Admin` | Approve or reject provider + real-time notify |
| Admin | `GET /api/admin/analytics` | `Admin` | Aggregations (status, category, area, revenue, providers) |
| Admin | `GET /api/admin/export/csv` | `Admin` | Download filtered CSV report |
| Public | `GET /api/public/track/:trackingNumber` | Public | Non-PII QR tracking timeline |

---

## AI Tools Disclosure (FemHack 2026 Rule Compliance)

- AI coding assistant (**Antigravity / Google DeepMind AI Assistant**) was used to architect, scaffold, and verify the backend modules, Mongoose immutability guards, idempotency handling, and automated test suite.
- All synthetic records originate from the official **Sahulat Data Pack (FemHack 2026)**; no real personal data or third-party credentials are stored or committed.
