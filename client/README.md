# Sahulat client

The Sahulat web app is a React 18 single-page application built with Vite, Tailwind CSS, React Router, Axios and React Hook Form. Booking, tracking and notification updates use visibility-aware HTTP polling.

## Run locally

1. Start the Sahulat API at `http://localhost:5000` and seed its demo data.
2. From this directory, run `npm install` and then `npm run dev`.
3. Open `http://localhost:5173`.

Vite proxies `/api` and `/uploads` to the local API. To use another deployment, copy `.env.example` to `.env.local` and set `VITE_API_URL`. `VITE_DEMO_ADMIN_EMAIL` controls only the email prefilled by the admin demo button. These are public client settings; keep passwords and invite codes in the server environment.

Run `npm run build` to generate the production bundle in `dist/`.

## Demo sign-in

The server seed script creates:

| Role | Email | Password |
| --- | --- | --- |
| Customer | `customer@sahulat.pk` | `Customer@123` |
| Provider | `provider@sahulat.pk` | `Provider@123` |
| Admin | `admin@sahulat.pk` | `Admin@123` |

The admin email and password may be overridden by the server's `ADMIN_EMAIL` and `ADMIN_PASSWORD` settings. If the email changes, set `VITE_DEMO_ADMIN_EMAIL` to match. The demo buttons only prefill credentials; they do not bypass authentication.

## App routes

- Public: `/`, `/services`, `/track`, `/track/:trackingNumber`, `/login`, `/register`
- Customer: `/customer/dashboard`, `/customer/bookings`, `/customer/bookings/:id`, `/customer/wallet`
- Provider: `/provider/dashboard`, `/provider/jobs`, `/provider/onboarding`, `/provider/availability`
- Admin: `/admin/dashboard`, `/admin/providers`, `/admin/bookings`

Portal routes require an authenticated account with the matching role. English and Urdu are available from the global language toggle.
