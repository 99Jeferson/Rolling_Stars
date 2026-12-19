# Rolling Stars Cottages & Lounge — Full-Stack Booking

A full-stack hotel site with **real booking** and a **booking dashboard**. Built with HTML, CSS, vanilla JavaScript, Node.js, Express, and PostgreSQL.

---

## Run locally (full stack)

1. **Install dependencies**
   ```bash
   npm install
   ```

2. **Configure PostgreSQL**

   Install [Docker Desktop](https://www.docker.com/products/docker-desktop/) and start it. Set `DB_USER=postgres`, `DB_HOST=localhost`, `DB_NAME=rollingstar_db`, `DB_PASSWORD=rollingstars_dev`, and `DB_PORT=5432` in `.env`. If `.env` does not exist yet, copy `.env.example` to create it; preserve any existing email or payment settings.

   Start PostgreSQL from the project directory:
   ```bash
   docker compose up -d
   ```

   This downloads and starts PostgreSQL 16, creates the `rollingstar_db` database, and keeps its data in a Docker volume. The app creates its booking table when it starts.

   Start PostgreSQL before the Node server. If the Node server is already running, restart it after PostgreSQL is ready so the app can initialize its tables.

   If you prefer the native Windows installer, download it from [postgresql.org/download/windows](https://www.postgresql.org/download/windows/). Create a database named `rollingstar_db`, then set `DB_USER`, `DB_PASSWORD`, `DB_HOST=localhost`, and `DB_PORT=5432` in `.env` to match the PostgreSQL account and server you configured.

3. **Start the server**
   ```bash
   npm start
   ```

4. **Open in browser**
   - Home & booking: [http://localhost:3000](http://localhost:3000)
   - Dashboard: [http://localhost:3000/dashboard.html](http://localhost:3000/dashboard.html)

The server serves the site and API. Bookings are stored in PostgreSQL. If the server reports `ECONNREFUSED`, make sure PostgreSQL is running and listening on the host and port in `.env`.

---

## Features

- **Booking form** (name, email, dates, guests, room type) → POSTs to `/api/bookings` and shows a “View your bookings” link.
- **Booking dashboard** (`dashboard.html`): list all bookings or filter by email; cancel a booking (DELETE).

---

## API

| Method | Path | Description |
|--------|------|-------------|
| GET | `/api/bookings` | List all bookings |
| GET | `/api/bookings?email=...` | List bookings for that email |
| GET | `/api/bookings/:id` | Get one booking |
| POST | `/api/bookings` | Create booking (body: `guestName`, `email`, `checkIn`, `checkOut`, `guests`, `roomType`) |
| DELETE | `/api/bookings/:id` | Delete a booking |

---

## File structure

```
.
├── index.html       # Home + booking form
├── dashboard.html   # Booking dashboard
├── style.css        # Shared styles
├── script.js        # Home page logic + form → API
├── dashboard.js     # Dashboard fetch + table + cancel
├── server.js        # Express app + static + API routes
├── db.js            # PostgreSQL init + booking queries
├── docker-compose.yml # Local PostgreSQL service
├── package.json
├── favicon.svg
├── netlify.toml     # (for static-only deploy)
├── vercel.json
├── .gitignore
└── README.md
```

---

## Deployment (full stack)

Static hosts (Netlify, Vercel, GitHub Pages) only serve static files. To run the **API + site** in production you need a Node host:

### Option 1: Railway

1. Push the repo to GitHub.
2. Go to [railway.app](https://railway.app) → **New Project** → **Deploy from GitHub**.
3. Select the repo; Railway detects Node. Set **Start Command**: `npm start`, **Root Directory**: `.`
4. Add a **Public Domain** in Settings. Use that URL as the site (e.g. `https://your-app.railway.app`).
5. Configure a managed PostgreSQL database using the hosting provider's environment variables. Do not use the local development password in production.

### Option 2: Render

1. Push to GitHub.
2. [render.com](https://render.com) → **New** → **Web Service** → connect repo.
3. **Build**: `npm install`  
   **Start**: `npm start`  
   **Environment**: add `PORT` if Render sets it.
4. Deploy. Your site + API will be at the given Render URL.

### Option 3: Fly.io / other Node hosts

Run `npm start` and expose the app on the port provided by the host (often `process.env.PORT`). The app already uses `PORT` from the environment.

---

## Security

- **Headers:** For static-only deploys, `netlify.toml` / `vercel.json` set security headers. When you deploy the Node app, set similar headers in Express (e.g. `helmet`) or at the reverse proxy.
- **Input:** User input is escaped in the front end; the API validates and trims body fields.
- **Secrets:** Keep `.env` out of version control (see `.gitignore`). Copy `.env.example` to `.env` for local development and put database passwords, SMTP passwords, and provider API keys only in `.env`. Never commit or share the populated `.env` file. The example database password is for local development only.
- **Deployment:** Configure the same secrets as environment variables in your hosting provider rather than uploading `.env`.

---

## Run locally (static only, no API)

If you only open `index.html` or use a static server (e.g. `npx serve .`), the booking form will try to POST to `/api/bookings` and will fail unless the full Node server is running. Use `npm start` for a working booking flow.
