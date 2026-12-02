# Solarzed Development Guide

## Stack

| Layer | Technology |
|-------|------------|
| Backend API | ASP.NET Core 10 Web API |
| Database ORM | EF Core 10 Code First → SQL Server LocalDB |
| Frontend | Next.js 16 + TypeScript + Tailwind CSS 4 |

## Quick Start

### 1. Start SQL Server LocalDB
```
sqllocaldb start MSSQLLocalDB
```

### 2. Run the Backend API (port 5000)
```
cd backend/Solarzed.Api
dotnet run --urls http://localhost:5000
```
On first run it prints the admin password. The DB and tables are created automatically.

### 3. Run the Frontend (port 3000)
```
cd frontend
npm install   # first time only
npm run dev
```

Open http://localhost:3000

## Project Structure

```
backend/
  Solarzed.Api/
    Domain/           EF Core entities (WarrantyRegistration, Roll, CoverageSetting, AdminUser)
    Infrastructure/   AppDbContext
    Application/      WarrantyService, RollService (business logic)
    Controllers/      RegistrationController, WarrantyController, AdminController
    Migrations/       EF Core Code First migrations
    Program.cs        DI, JWT, CORS, auto-migrate

frontend/
  src/
    app/
      page.tsx              Home
      warranty/page.tsx     Customer warranty inquiry
      register/page.tsx     Installer registration
      admin/page.tsx        Admin panel
    lib/api.ts              API client
```

## API Endpoints

| Method | Path | Auth | Description |
|--------|------|------|-------------|
| POST | /api/registrations | — | Submit warranty registration |
| GET | /api/warranty?q= | — | Certificate check by VIN only (never by warranty number) |
| GET | /api/registrations/:code | — | Get by code |
| POST | /api/admin/login | — | Get JWT token |
| GET | /api/admin/overview | JWT | Dashboard stats |
| GET | /api/admin/warranties | JWT | List with filters |
| POST | /api/admin/warranties/:code/decision | JWT | Approve/reject |
| GET | /api/admin/rolls | JWT | Roll inventory |
| POST | /api/admin/rolls | JWT | Receive new rolls |
| GET/POST | /api/admin/settings | JWT | Coverage durations |

## Legacy (Node.js) server

The original Node.js server is still in the root: `serve.cjs`, `solarzed-server.cjs`, `solarzed-admin.cjs`.  
Run it with: `node serve.cjs`  
Static files: `dist/`

Once the .NET + Next.js rewrite reaches parity the legacy server can be removed.

## Verification

Carton QR issuance, printing and customer SMS activation are documented in
[`QR-ACTIVATION.md`](QR-ACTIVATION.md). Use the current `/admin` route for this
feature; it is not added to the legacy `/admin.html` server.

```powershell
# Repository root
dotnet restore backend/Solarzed.slnx --source https://api.nuget.org/v3/index.json
dotnet test backend/Solarzed.slnx -c Release --no-restore

# frontend/
npm run test:e2e
```

See `backend/Solarzed.Api.Tests/README.md` for the legacy-to-xUnit coverage map,
and `frontend/tests/README.md` for real Chrome/API/LocalDB testing. Browser tests
use ports 3100/5100 and the separate `SolarzedBrowserTests` database. Set
`FrontendOrigin` to the frontend origin when running the API on a custom setup.

Coverage durations are configured in Admin → Settings, with separate film and
installation periods for tint and PPF. No business duration is selected by
default. Changes are applied when activating a warranty, not retroactively.

## Management analytics

Open Admin → آمار (`/admin#stats`). The six views cover the executive overview,
roll distribution, vehicle installations and film usage, installer performance,
geography, and current inventory/data quality. Global filters support multiple
selections, dependent cities/vehicle models, custom comparison periods, and
browser-local saved views with configurable overview widgets. Installer profiles
compare peers in the same city or another selected installer. Excel reports allow
column selection; the print button uses the browser's print/save-as-PDF dialog.

`GET /api/admin/stats` counts distinct roll IDs for rolls and separate warranty
registrations for vehicles. A delivery is a real BoxTransfer with a destination
phone, excluding activation marker batches (`ACT-`). Repeat handovers count once
per roll in period totals; event counts and per-recipient counts are separate.
A handover is not evidence of a sale, payment, revenue, or an official distributor
relationship. Those records, marketing attribution and customer ratings are not
present in the current data model and are explicitly unavailable in the UI.

Installation dates filter installations; event dates filter receipts and
deliveries. Inventory uses current holders and all-time consumption, independent
of the installation period. Warranty/partner status and claims are current state
on the selected installation cohort, not reconstructed historical snapshots.
Funnel steps are nested sets of rolls received in the period with recorded,
chronological receipt/card/delivery/installation events through the range end.
Monthly buckets use Gregorian calendar months with Persian display labels.
Map markers use saved installer coordinates; no guessed locations are generated.

Analytics verification (no production database or real SMS):

```powershell
dotnet test backend/Solarzed.Api.Tests -c Release --no-restore --filter FullyQualifiedName~StatsTests
# In frontend (use npm run test:stats when npm is on PATH):
node node_modules/@playwright/test/cli.js test --config playwright.stats.config.ts
```

The isolated browser suite uses API fixtures on port 3110; aggregation and
filter semantics are independently covered by the backend tests. Screenshots
and failure traces are written to `frontend/test-results/stats/`.
