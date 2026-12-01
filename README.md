## Spuštění

Potřebuješ Node.js 24 a spuštěný Docker Desktop.

```bash
npm install
cp .env.example .env
docker compose up -d --wait   # spustí PostgreSQL a MongoDB
npm run db:init               # vytvoří tabulky a testovací data
npm start                     # API na http://localhost:3000
```

Testy:

```bash
npm test
```

Zastavení databází: `docker compose stop`
