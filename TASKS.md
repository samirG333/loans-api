# Rozdělení úkolů – vypůjčky API (trial)

Stack: Node.js, Express, `pg`, `mongodb`, Zod, `node:test`. ESM (`"type": "module"`).

## Struktura projektu

```
src/
  config.js                 # načtení env proměnných
  db/postgres.js            # pg Pool
  db/mongo.js               # MongoClient + db "vypujcky"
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

- [x] Spustit databáze: v `vypujcky-api` → `docker compose up -d --wait` → obě služby `healthy` (každý na svém notebooku; Samir ✅)
- [x] Tomáš: `git clone`, `npm install`, `cp .env.example .env`

## Samir – databáze a data

- [x] **Hned první (~10 min):** `npm init`, `package.json` (`start`, `test`, `db:init`), instalace závislostí, prázdná struktura složek, `.env.example` → commit + push, ať může Tomáš začít
- [x] `src/config.js`, `src/db/postgres.js`, `src/db/mongo.js`
- [x] `scripts/init-db.js`: vlastní objekty oddělené od jiných projektů (Postgres schéma `vypujcky`, Mongo databáze `vypujcky`); `CREATE TABLE IF NOT EXISTS users / items` (CHECK `total > 0`, `name` 1–120 znaků a ne jen mezery), seed s pevnými ID přes `ON CONFLICT DO NOTHING` (2 uživatelé, 2 položky, jedna s `total = 1`), seed položky ověřit přes `itemSchema`, smazání kolekce `loans` + index `{ userId: 1, createdAt: -1 }`
- [x] 3 repositories podle tabulky výše
- [x] README: spuštění DB (`docker compose up -d --wait` z kořene projektu), konfigurace, `npm run db:init`

## Tomáš – HTTP, pravidla, test

- [x] `src/errors.js`, `src/schemas.js` (Zod: `userId`, `itemId` kladná celá čísla; `itemSchema`: `name` 1–120 znaků a ne jen mezery, `total` kladné celé číslo – použije ho seed)
- [x] `src/services/itemService.js` (`available = total − počet výpůjček`)
- [x] `src/services/loanService.js`: ověř uživatele (404) → ověř položku (404) → `available <= 0` → 409 → vytvoř výpůjčku (ID a `createdAt` určuje server); `listUserLoans` taky ověří uživatele (404)
- [x] `src/routes/index.js`, `src/app.js` (error middleware), `src/server.js`
- [x] `test/loanService.test.js`: fake repositories, `total = 1` a 1 existující výpůjčka → `createLoan` hodí `ConflictError` a `loanRepository.create` se **nezavolá**
- [x] README: příklady API (curl) a známá omezení

## Spolu (posledních ~25 min)

- [x] Propojit services se skutečnými repositories v `app.js`, `npm run db:init`, `npm start`
- [x] Demo přes curl: katalog → výpůjčka posledního kusu (201) → další pokus (409) → `npm test`
- [ ] Umět vysvětlit: validace = Zod v routes + pravidla v services; tok dat routes → services → repositories → DB
- [ ] Bonus: souběh na poslední kus (dva současné `POST /loans` projdou oba – proč a jak to řešit)

## Fáze 2 – pokračování podle zadání učitele

Zdroj: `Hackathon Trial Assignment.pdf`. Část „Ukázka plného zadání hackathonu“ (role, JWT, audit, 210 min) je jen ukázka formy hackathonu, **na trialu se nedělá**.

| Bod zadání | Stav |
|---|---|
| 1. Model User / Item / Loan, `name` 1–120 bez samých mezer, `total` kladné celé | ✅ |
| 2. Users + items v Postgresu, loans v Mongu, opakovatelný init + seed, vazby ověřené v aplikaci | ✅ |
| 3. API: health, katalog s `available`, výpůjčka, výpůjčky uživatele; ID a čas určuje server | ✅ |
| 4. Validace schématem, srozumitelné chyby, `available` při postupném použití neklesne pod 0 | ✅ |
| 5. Oddělené vrstvy + unit test „při nulové dostupnosti se výpůjčka nevytvoří“ | ✅ |
| 6. **Plán dotazu MongoDB před a po vytvoření indexu** | ❌ chybí |
| README: spuštění, konfigurace obou DB, příprava dat, příklady API, **známá omezení** | ⚠️ omezení a architektura zmizely při přepisu README |

### Samir – plán dotazu MongoDB (bod 6, data a skript)

- [ ] `scripts/explain-loans.js` + skript `"db:explain"` v `package.json` (stejně jako `db:init`: `node --env-file-if-exists=.env ...`)
- [ ] **Vlastní kolekce** `loans_plan` v databázi `vypujcky` – ne `loans` (testovací data by rozbila `available` v API) a ne `trial_plan_loans` z příkladu učitele. Opakovatelné: skript na začátku smaže **jen** `loans_plan` a vytvoří ji znovu; cizí kolekce ani indexy nemazat
- [ ] Data: 10 000 dokumentů stejného tvaru jako v aplikaci `{ userId, itemId, createdAt }`, `userId` jako **číslo**. 10 z nich patří **skutečnému uživateli `1` (Alice ze seedu)**, ostatní ID mimo seed (např. `1000 + i`). `createdAt` různé časy, ať má řazení smysl
- [ ] Dotaz = **skutečný aplikační dotaz** z `loanRepository.findByUserId`: `find({ userId: 1 }).sort({ createdAt: -1 })`
- [ ] Před indexem: `getIndexes()` (jen `_id_`) → `explain("executionStats")` → uložit do `docs/plans/mongo-before.json`
- [ ] `createIndex({ userId: 1, createdAt: -1 }, { name: "loans_plan_user_created_idx" })` → stejný `explain` → `docs/plans/mongo-after.json`
- [ ] Skript vypíše krátké shrnutí obou běhů: stages vítězného plánu (`COLLSCAN`/`SORT` vs. `IXSCAN`/`FETCH`), `nReturned`, `totalKeysExamined`, `totalDocsExamined`
- [ ] Úklid: smazat omylem commitnutý soubor `"use(\"vypujcky\");.js"`; u `loans.mongodb.js` se domluvit, jestli zůstane jako playground

### Tomáš – vysvětlení plánů a README

- [ ] README sekce „Plán dotazu (MongoDB)“: jak spustit (`npm run db:explain`), tabulka před/po **ze skutečného běhu** (stage, `nReturned`, `totalKeysExamined`, `totalDocsExamined`), odkaz na `docs/plans/*.json`
- [ ] Vysvětlení v README: před = `COLLSCAN` přes všech 10 000 dokumentů + řazení v paměti (`SORT`); po = `IXSCAN` → `FETCH`, prozkoumá jen ~10 klíčů a 10 dokumentů a řazení odpadne, protože index má i `createdAt: -1`. Popsat, co **skutečně** nastalo – plánovač index použít nemusí, časy z jednoho běhu nejsou měření výkonu
- [ ] Dopad indexu na zápisy a místo: každý `insertOne` do výpůjček aktualizuje i index (pomalejší zápis, víc místa na disku); u nás převažuje čtení „moje výpůjčky“, takže se vyplatí
- [ ] Umět vysvětlit pořadí polí indexu: `userId` (rovnost) první, `createdAt` (řazení) druhé – a že stejný index vytváří `init-db.js` na kolekci `loans`
- [ ] README: vrátit sekce „Architektura“ (routes → services → repositories → DB, validace = Zod v routes + pravidla v services) a „Známá omezení“ (souběh na poslední kus, `userId` posílá klient = není autentizace, nejde vrátit výpůjčku, bez stránkování)

### Spolu – ukázka (podle „Co připravit k ukázce“)

- [ ] Spuštění z čisté kopie podle README: `git clone` → `npm install` → `cp .env.example .env` → `docker compose up -d --wait` → `npm run db:init` → `npm start`
- [ ] Pořadí dema: `GET /items` → výpůjčka posledního kusu (201) → další pokus (409) → `npm test` → `npm run db:explain` (oba plány)
- [ ] Každý zvlášť umí vysvětlit: kde je validace, tok dat vrstvami, co ukazují oba plány a cena indexu při zápisech

### Pokud zbude čas

- [ ] Tomáš: ochrana před dvěma souběžnými `POST /loans` na poslední kus – návrh + ověření skriptem se dvěma paralelními požadavky (uspět smí právě jeden). Atomicky jde pravidlo vynutit jen uvnitř jedné databáze: buď výpůjčky do Postgresu a transakce se `SELECT ... FOR UPDATE` na položce, nebo v Mongu podmíněný `findOneAndUpdate` na počítadle volných kusů. Mění rozhraní repositories → **domluvit se Samirem**
- [ ] Samir: doplňující plán v Postgresu (`EXPLAIN (ANALYZE, BUFFERS)` před a po indexu) na vlastní tabulce, ne na `vypujcky.items`

## Časový plán

| Čas | Co |
|---|---|
| 0–10 min | Samir pushne kostru, oba projdou tento soubor |
| 10–60 min | paralelní práce, často `git pull` / `push` |
| 60–75 min | propojení a ladění |
| 75–90 min | README, nácvik dema |
