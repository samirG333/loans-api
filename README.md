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

## API – příklady

ID uživatelů a položek odpovídají seed datům z `npm run db:init`.

```bash
# stav databází
curl -s localhost:3000/health
# {"status":"ok","postgres":"ok","mongo":"ok"}

# katalog s počtem volných kusů
curl -s localhost:3000/items
# [{"id":1,"name":"...","total":3,"available":3}, ...]

# výpůjčka → 201
curl -s -X POST localhost:3000/loans \
  -H 'Content-Type: application/json' \
  -d '{"userId":1,"itemId":2}'
# {"id":"...","userId":1,"itemId":2,"createdAt":"2026-12-01T10:00:00.000Z"}

# poslední kus už je půjčený → 409
# {"error":{"code":"ITEM_UNAVAILABLE","message":"Položka 2 není dostupná"}}

# výpůjčky uživatele
curl -s localhost:3000/users/1/loans
```

Chyby mají tvar `{ "error": { "code", "message" } }`:

| Status | `code` | Kdy |
|---|---|---|
| 400 | `VALIDATION_ERROR` | `userId` / `itemId` nejsou kladná celá čísla, neplatný JSON |
| 404 | `NOT_FOUND` | uživatel nebo položka neexistuje, neznámá cesta |
| 409 | `ITEM_UNAVAILABLE` | žádný volný kus |

## Architektura

`routes` (Zod validace vstupu, HTTP) → `services` (pravidla: existence, dostupnost) → `repositories` (SQL / Mongo dotazy) → DB.
Services dostávají repositories parametrem, proto jdou testovat bez databáze (`npm test`).

## Známá omezení

- **Souběh na poslední kus:** kontrola dostupnosti (`countByItemId`) a zápis (`create`) jsou dva samostatné kroky. Dva současné `POST /loans` na poslední kus můžou projít oba a `available` pak klesne pod nulu. Položky jsou v Postgresu a výpůjčky v Mongu, takže to nejde vyřešit jednou transakcí. Řešení: přesunout výpůjčky do Postgresu a zamknout položku (`SELECT ... FOR UPDATE`) v transakci, nebo v Mongu atomicky rezervovat počítadlo kusů (`findOneAndUpdate` s podmínkou `available > 0`).
- Výpůjčky nejde vrátit (chybí endpoint), takže `available` jen klesá.
- Žádná autentizace – kdokoli si může půjčit za kohokoli.
- Žádné stránkování `GET /items` ani `GET /users/:userId/loans`.
