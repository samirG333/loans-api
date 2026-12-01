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

## Fáze 2 – plné zadání (ukázka hackathonu: role, přihlášení, vrácení, audit)

Zdroj: `Hackathon Trial Assignment - extended.pdf`, část „Ukázka plného zadání hackathonu“. Rozhraní z fáze 1 výše se tím mění (vlastník výpůjčky se bere z tokenu, ne z těla požadavku) – **nové rozhraní repositories se domlouvá hned na začátku**.

Pravidla zadání, která platí pro všechno níže:
- kód, komentáře, schémata, texty API a testy **anglicky**, dokumentace může být česky
- veřejné Git repo, žádná tajemství v repu (`.env` je v `.gitignore`, v `.env.example` jen placeholder)
- každý z nás musí rozumět celému řešení; při prezentaci odpovídá každý zvlášť bez AI

### Datový model (podle zadání)

| Entita | Atributy a pravidla |
|---|---|
| User | `id`, `displayName`, `role` (`editor` / `viewer` / `admin`), `username`, `passwordHash` |
| Item | `id`, `name` (1–120 znaků, ne jen mezery), `description` (max 1000), `total` (1–100, celé číslo) |
| Loan | `id`, `itemId` → Item, `ownerId` → User, `status` (`active` / `returned`), `createdAt` |
| AuditEvent | `id`, `loanId`, `actorId` → User, `action`, `at` |

Pravidla: ID, vlastníka a čas určuje server. Nová výpůjčka je `active`. Klient nesmí měnit roli ani vlastníka. Vstupy nesmí obsahovat nepovolená pole (Zod `.strict()`). Aktivních výpůjček položky nesmí být víc než `total`, ani při souběhu. `total` nelze snížit pod počet aktivních výpůjček. Vrácení je jednorázový přechod `active` → `returned`, opakované vrácení se odmítne. Cizí a neexistující výpůjčka musí mít pro běžného uživatele **stejnou** chybovou odpověď (404).

Oprávnění: editor vidí katalog, vytvoří a vidí vlastní výpůjčky a vlastní aktivní vrátí. Viewer čte katalog a své výpůjčky. Admin vytváří a upravuje položky a vidí jejich výpůjčky.

Přihlášení: vlastní (`username` + heslo), uživatelé `alice`, `bob` (editor), `viewer` (viewer), `admin` (admin), heslo `demo-pass` uložené jako hash. Chráněné operace přes JWT (bearer token v hlavičce `Authorization`, nikdy v URL; server ověřuje podpis a expiraci).

### Rozhodnutí o databázích a rozhraní (HOTOVO – neměnit bez domluvy)

Vychází ze stávajícího projektu: `users` a `items` jsou v PostgreSQL, `loans` v MongoDB (to chce zadání v bodu 2 a už to tak máme). Repositories zůstávají moduly s exportovanými funkcemi (`import * as loanRepository`).

**Rozdělení entit**

| Entita | Kde | Proč |
|---|---|---|
| `users`, `items` | PostgreSQL, schéma `vypujcky` | Pevná struktura, `CHECK` pravidla (role, `total` 1–100, délka názvu), unikátní `username` |
| `loans` | MongoDB, kolekce `loans` | Výpůjčky už v Mongu jsou; dokumenty se jen vkládají a čtou podle uživatele / položky |
| `AuditEvent` | MongoDB, kolekce `audit_events` | Append-only události, čtou se podle `loanId` od nejstarší |

Vazby mezi databázemi (`loans.ownerId` → `users`, `loans.itemId` → `items`, `audit_events.loanId` → `loans`) se ověřují v aplikaci: service nejdřív najde uživatele a položku v Postgresu, teprve pak zapíše do Mongu.

**Atomický limit `total` – „kus se přidělí jen jednou“ (v Mongu, bez transakcí)**
Každá aktivní výpůjčka drží číslo kusu `slot` (1 až `total`). Unikátní **částečný index** `{ itemId: 1, slot: 1 }` s `partialFilterExpression: { status: "active" }` databázi zakáže, aby dvě aktivní výpůjčky držely stejný kus. Vytvoření výpůjčky zkouší `insertOne` se `slot` 1, 2, … `total`; chyba duplicitního klíče (kód `11000`) znamená „kus je obsazený“, zkusí se další. Když jsou obsazené všechny, výsledek je „unavailable“ (409). Dva souběžné požadavky na poslední kus se utkají o stejný `slot` a unikátní index pustí jen jeden. Vrácení nastaví `status: "returned"`, výpůjčka vypadne z částečného indexu a kus je zase volný.
Omezení: `total` žije v Postgresu, takže snížení `total` souběžně s vytvářením výpůjčky atomicky ošetřit nejde. Při snížení se kontroluje aktuální počet aktivních výpůjček (aplikačně) – zapsat do README jako známé omezení.

**Indexy**
- Mongo `loans`: unikátní částečný `{ itemId: 1, slot: 1 }` (pravidlo i rychlé hledání volného kusu), `{ ownerId: 1, createdAt: -1 }` (výpis vlastních výpůjček od nejnovější), `{ itemId: 1, status: 1 }` (počet aktivních výpůjček a výpůjčky položky)
- Mongo `audit_events`: `{ loanId: 1, at: 1 }` (audit od nejstaršího)
- Postgres: `users.username` UNIQUE (přihlášení), primární klíče
- Cena: každý `insertOne` / změna `status` aktualizuje všechny indexy kolekce (pomalejší zápisy, víc místa). U nás se čte víc než píše a unikátní index je navíc nositelem pravidla

**Selhání zápisu auditu**: audit se zapisuje až **po** uložení výpůjčky (není společná transakce mezi kolekcemi / DB). Když zápis selže, výpůjčka zůstane platná, chyba se zaloguje a požadavek skončí úspěchem. Omezení zapsat do README: audit může při výpadku chybět.

**Tvary dat**: `loan = { id, itemId, ownerId, status, createdAt }` (`id` je string z Mongo `_id`, `slot` je interní a ven se nevrací), `item = { id, name, description, total }`, `user = { id, displayName, role }`, `auditEvent = { id, loanId, actorId, action, at }`. ID uživatelů a položek jsou čísla, ID výpůjček a auditu 24znakový hex string. `action` ∈ `loan.created`, `loan.returned`.

**Repositories** (všechny async; pravidla jsou ve službách, repository jen vrací výsledek). Dostupnost `available = total − počet aktivních výpůjček` počítá `itemService`, jako dosud:

| Funkce | Vrací |
|---|---|
| `userRepository.findById(id)` | `user` nebo `null` |
| `userRepository.findByUsername(username)` | `user` + `passwordHash` nebo `null` (jen pro přihlášení) |
| `itemRepository.findAll()` | `[item]` |
| `itemRepository.findById(id)` | `item` nebo `null` |
| `itemRepository.create({ name, description, total })` | `item` |
| `itemRepository.update(id, patch)` | `item` nebo `null` (neexistuje) |
| `loanRepository.createIfAvailable({ ownerId, itemId, total })` | `{ status: "created", loan }` nebo `{ status: "unavailable" }` |
| `loanRepository.markReturned(id)` | `loan`, nebo `null` když neexistuje nebo už není `active` |
| `loanRepository.findById(id)` | `loan` nebo `null` |
| `loanRepository.findByOwner(ownerId)` | `[loan]` od nejnovější |
| `loanRepository.findByItemId(itemId)` | `[loan]` od nejnovější |
| `loanRepository.countActiveByItemId(itemId)` | `number` |
| `loanRepository.countActiveGroupedByItem()` | `Map<itemId, count>` |
| `auditRepository.append({ loanId, actorId, action })` | `auditEvent` (`at` doplní repository) |
| `auditRepository.findByLoanId(loanId)` | `[auditEvent]` od nejstaršího |

Služby dál dostávají repositories parametrem (`createLoanService({ userRepository, itemRepository, loanRepository, auditRepository })`), aby šly testovat bez databáze.

**Veřejné a chráněné operace**

| Metoda a cesta | Přístup | Kdo smí |
|---|---|---|
| `GET /health` | public | kdokoli |
| `POST /auth/login` | public | kdokoli (přihlášení musí jít bez přihlášení) |
| `GET /auth/me` | protected | každý přihlášený |
| `GET /items`, `GET /items/:id` | protected | editor, viewer, admin |
| `POST /loans` | protected | editor (vlastník se bere z tokenu) |
| `GET /loans` | protected | editor, viewer (vlastní výpůjčky) |
| `GET /loans/:id` | protected | vlastník nebo admin |
| `POST /loans/:id/return` | protected | editor, jen vlastní aktivní |
| `GET /loans/:id/audit` | protected | vlastník nebo admin, od nejstaršího |
| `POST /items`, `PATCH /items/:id` | protected | admin |
| `GET /items/:id/loans` | protected | admin |

Cizí nebo neexistující výpůjčka dává běžnému uživateli vždy stejné `404 NOT_FOUND`. Zdůvodnění public / protected: katalog i výpůjčky jsou podle zadání vázané na roli, takže veřejné je jen to, co je nutné ke zjištění stavu služby a k přihlášení.

### Samir – databáze, data, atomicita

- [ ] `scripts/init-db.js` – Postgres: `DROP SCHEMA IF EXISTS vypujcky CASCADE` + znovu vytvořit; tabulky `users` (role, `username` UNIQUE, `password_hash`) a `items` (`description`, `total` CHECK 1–100) s `CHECK` pravidly
- [ ] `scripts/init-db.js` – Mongo: smazat jen `loans` a `audit_events` (vlastní kolekce), vytvořit indexy z rozhodnutí výše (unikátní částečný `{ itemId, slot }`, `{ ownerId, createdAt }`, `{ itemId, status }`, `audit_events { loanId, at }`)
- [ ] Seed: `alice`, `bob`, `viewer`, `admin` s heslem `demo-pass` jako hash (používá `src/auth/password.js` od Tomáše – **ten push dřív, než se do toho pustím**), pár položek s popisem, jedna s `total = 1`
- [ ] `loanRepository` přepsat podle tabulky: `createIfAvailable` se `slot` a duplicitním klíčem, `markReturned`, `findById` (neplatné ObjectId → `null`), `findByOwner`, `findByItemId`, `countActive...`; pole `userId` se přejmenuje na `ownerId`
- [ ] `userRepository` (role, `findByUsername`) a `itemRepository` (`description`, `create`, `update`)
- [ ] `auditRepository` (Mongo): `append`, `findByLoanId` od nejstaršího
- [ ] `scripts/concurrency-check.js`: dva souběžné `createIfAvailable` na poslední kus → uspět smí **právě jeden** (výsledek zapsat do README)
- [ ] `architecture.md`: část o datové vrstvě – rozdělení SQL/Mongo, vazby, indexy a jejich zdůvodnění, atomicita přes `slot`

### Tomáš – přihlášení, pravidla, HTTP

- [ ] **Nejdřív** `src/auth/password.js` (hash a ověření hesla, např. `node:crypto` scrypt) a pushnout, Samir ho potřebuje do seedu
- [ ] Přihlášení: `POST /auth/login` (`username`, `password`) → JWT s krátkou expirací (zdokumentovat), tajný klíč z `.env`; `GET /auth/me` (identita a role). Odhlášení = klient zahodí token (zdokumentovat)
- [ ] Middleware `authenticate` (chybí / neplatný token → 401) a `requireRole` (nedostatečná role → 403)
- [ ] Zod schémata všech vstupů včetně ID a parametrů (ID výpůjčky = 24znakový hex string), `.strict()`, jednotný formát chyb `{ error: { code, message } }` pro 400, 401, 403, 404, 409, 500
- [ ] `loanService`: vytvoření výpůjčky (vlastník z tokenu, jen editor), výpis a detail vlastních, vrácení vlastní aktivní (druhé vrácení → 409); cizí nebo neexistující → stejné 404
- [ ] `itemService`: katalog s dostupností, admin vytvoří a upraví položku (snížení `total` pod počet aktivních výpůjček odmítne službou), admin vidí výpůjčky položky
- [ ] `auditService`: zapíše událost při vytvoření a vrácení výpůjčky (`action` = provedená operace, `at` určuje server); čtení audit eventů vlastníkem výpůjčky nebo adminem, od nejstaršího; bez hesel a tokenů
- [ ] Routes a `app.js` podle dohodnutého rozdělení public / protected
- [ ] `docs/openapi.yaml`: operace, vstupy a výstupy, validace, autentizace, public/protected, chyby; musí odpovídat implementaci
- [ ] Unit testy bez sítě a databáze (fake repositories): úspěšná operace, neplatný vstup, nepřihlášený přístup, zakázaná role, cizí vlastnictví, plus dvojité vrácení a překročení `total`

### Spolu – dokumentace a ověření

- [ ] Průchod skutečným API a oběma databázemi (přihlášení → katalog → výpůjčka posledního kusu → další pokus odmítnut → vrácení → audit), výsledky do README
- [ ] `unit-test-scenarios.md`: krátká tabulka scénářů a jeden průchod přes API se skutečnými databázemi
- [ ] `architecture.md` (cca 1 strana): architektura, technologie, modely a vazby, rozdělení SQL/Mongo, indexy, zdůvodnění rozhodnutí
- [ ] `README.md`: spuštění z čisté kopie (`git clone` → `npm install` → `cp .env.example .env` → `docker compose up -d --wait` → `npm run db:init` → `npm start`) bez absolutních cest, přihlašovací údaje cvičných uživatelů, rozdělení práce, použití AI, ověření a omezení
- [ ] Kontrola: žádná tajemství v repu, `npm start` a `npm test` fungují na čisté kopii, kód a komentáře anglicky
- [ ] Příprava na prezentaci: každý zvlášť umí vysvětlit, kde je validace, jak data tečou vrstvami, proč je veřejná a chráněná část rozdělená právě takhle, jak se zajišťuje limit `total` při souběhu a jaký je dopad indexů na zápisy

### Pokud zbude čas

- [ ] Exekuční plán před indexem a po něm (`explain("executionStats")` v Mongu, `EXPLAIN (ANALYZE, BUFFERS)` v Postgresu) – podle zadání **volitelné**
- [ ] Přihlášení přes IdP (GitHub, Google) s mapováním identity na `User` a roli

## Časový plán

| Čas | Co |
|---|---|
| 0–10 min | Samir pushne kostru, oba projdou tento soubor |
| 10–60 min | paralelní práce, často `git pull` / `push` |
| 60–75 min | propojení a ladění |
| 75–90 min | README, nácvik dema |
