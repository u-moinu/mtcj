# Mall Tenant InfoSys

First release slice: local sign-in, operator isolation, dashboard, and tenant list.

## Requirements

- Node.js 20+
- MySQL 8

Default engine for a new operator is MySQL. The server also contains PostgreSQL and Microsoft SQL Server adapters. Those engines are not exercised by this slice.

## Start

```bash
cp .env.example .env
npm install
npm run setup
npm start
```

Open `http://127.0.0.1:3000`.

Demo accounts:

- Harbourline Malls: `layla.rahman@harbourline.example` / `Harbourline!234`
- Cedar Gate Properties: `omar.nasser@cedargate.example` / `Cedargate!234`
- Creek Galleria only: `nora.karim@harbourline.example` / `Harbourline!234`

## Tests

```bash
npm test
```

Tests reset the local MySQL databases used by setup.
