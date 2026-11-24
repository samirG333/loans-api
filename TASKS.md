# Rozdělení úkolů – vypůjčky API (trial)

Stack: Node.js, Express, `pg`, `mongodb`, Zod, `node:test`. ESM (`"type": "module"`).

## Struktura projektu

```
src/
  config.js                 # načtení env proměnných
  db/postgres.js            # pg Pool
  db/mongo.js               # MongoClient + db "workshop"
  repositories/             # PRÁCE S DATY (jen SQL / Mongo dotazy, žádná pravidla)
    userRepository.js
    itemRepository.js
    loanRepository.js
  services/                 # APLIKAČNÍ PRAVIDLA (nezná HTTP ani SQL)
    itemService.js
    loanService.js
  errors.js                 # NotFoundError, ConflictError, ValidationError
  schemas.js                # Zod schémata vstupů
  routes/                   # HTTP VSTUP (parsuje request, volá service, vrací JSON)
    index.js
  app.js                    # Express app + error middleware
  server.js                 # app.listen (npm start)
scripts/init-db.js          # vytvoření tabulek, indexů a seed dat (opakovatelné)
test/loanService.test.js    # unit test s fake repositories (npm test)
.env.example
README.md
```

## Dohodnuté rozhraní (NEMĚNIT bez domluvy)

Repositories (všechny async):

| Funkce | Vrací |
|---|---|
| `userRepository.findById(id)` | `{ id, displayName }` nebo `null` |
| `itemRepository.findAll()` | `[{ id, name, total }]` |
| `itemRepository.findById(id)` | `{ id, name, total }` nebo `null` |
| `loanRepository.countByItemId(itemId)` | `number` |
| `loanRepository.countGroupedByItem()` | `Map<itemId, count>` |
| `loanRepository.create({ userId, itemId, createdAt })` | `{ id, userId, itemId, createdAt }` |
| `loanRepository.findByUserId(userId)` | `[{ id, userId, itemId, createdAt }]` |

Services dostávají repositories parametrem (kvůli testu bez DB):

```js
const loanService = createLoanService({ userRepository, itemRepository, loanRepository });
await loanService.createLoan({ userId, itemId });   // 404 / 409 přes chyby z errors.js
await loanService.listUserLoans(userId);
const itemService = createItemService({ itemRepository, loanRepository });
await itemService.listItems();                      // [{ id, name, total, available }]
```

API:

| Metoda | Cesta | Odpověď |
|---|---|---|
| GET | `/health` | `200 { status: "ok", postgres: "ok", mongo: "ok" }` |
| GET | `/items` | `200 [{ id, name, total, available }]` |
| POST | `/loans` body `{ userId, itemId }` | `201 { id, userId, itemId, createdAt }` |
| GET | `/users/:userId/loans` | `200 [...]` |

Chyby: `{ error: { code, message } }` – `400 VALIDATION_ERROR`, `404 NOT_FOUND`, `409 ITEM_UNAVAILABLE`.

## Oba – hned na začátku

- [ ] Spustit databáze: `~/Projects/Hackathon Trial/bbsy-environment/compose.yaml` → `docker compose up -d --wait` → obě služby `healthy` (každý na svém notebooku; Samir ✅)
- [ ] Tomáš: `git clone`, `npm install`, `cp .env.example .env`

## Samir – databáze a data

- [x] **Hned první (~10 min):** `npm init`, `package.json` (`start`, `test`, `db:init`), instalace závislostí, prázdná struktura složek, `.env.example` → commit + push, ať může Tomáš začít
- [ ] `src/config.js`, `src/db/postgres.js`, `src/db/mongo.js`
- [ ] `scripts/init-db.js`: vlastní objekty oddělené od jiných projektů (Postgres schéma `vypujcky`, Mongo databáze `vypujcky`); `CREATE TABLE IF NOT EXISTS users / items` (CHECK `total > 0`, `name` 1–120 znaků a ne jen mezery), seed s pevnými ID přes `ON CONFLICT DO NOTHING` (2 uživatelé, 2 položky, jedna s `total = 1`), seed položky ověřit přes `itemSchema`, smazání kolekce `loans` + index `{ userId: 1, createdAt: -1 }`
- [ ] 3 repositories podle tabulky výše
- [ ] README: spuštění DB (`bbsy-environment`), konfigurace, `npm run db:init`

## Tomáš – HTTP, pravidla, test

- [ ] `src/errors.js`, `src/schemas.js` (Zod: `userId`, `itemId` kladná celá čísla; `itemSchema`: `name` 1–120 znaků a ne jen mezery, `total` kladné celé číslo – použije ho seed)
- [ ] `src/services/itemService.js` (`available = total − počet výpůjček`)
- [ ] `src/services/loanService.js`: ověř uživatele (404) → ověř položku (404) → `available <= 0` → 409 → vytvoř výpůjčku (ID a `createdAt` určuje server); `listUserLoans` taky ověří uživatele (404)
- [ ] `src/routes/index.js`, `src/app.js` (error middleware), `src/server.js`
- [ ] `test/loanService.test.js`: fake repositories, `total = 1` a 1 existující výpůjčka → `createLoan` hodí `ConflictError` a `loanRepository.create` se **nezavolá**
- [ ] README: příklady API (curl) a známá omezení

## Spolu (posledních ~25 min)

- [ ] Propojit services se skutečnými repositories v `app.js`, `npm run db:init`, `npm start`
- [ ] Demo přes curl: katalog → výpůjčka posledního kusu (201) → další pokus (409) → `npm test`
- [ ] Umět vysvětlit: validace = Zod v routes + pravidla v services; tok dat routes → services → repositories → DB
- [ ] Bonus: souběh na poslední kus (dva současné `POST /loans` projdou oba – proč a jak to řešit)

## Časový plán

| Čas | Co |
|---|---|
| 0–10 min | Samir pushne kostru, oba projdou tento soubor |
| 10–60 min | paralelní práce, často `git pull` / `push` |
| 60–75 min | propojení a ladění |
| 75–90 min | README, nácvik dema |
