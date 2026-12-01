# Přehled testovacích scénářů (`unit-test-scenarios.md`)

Tento dokument shrnuje automatizované unit a HTTP integrační testy aplikace a připravuje scénář koncového (E2E) ručního ověření proti skutečným instancím PostgreSQL a MongoDB.

## Spuštění automatizovaných testů

```bash
npm test
```

- Testy běží přes vestavěný runner `node --test` (`node:test`, `node:assert/strict`) – celkem **27 testů** v 6 souborech.
- **Nevyžadují databázi ani síť:** služby (`createAuthService`, `createItemService`, `createLoanService`, `createAuditService`) i celá Express aplikace (`createApp`) přijímají repositories jako parametry (dependency injection), takže testy pracují s in-memory fake repositories. HTTP integrační testy v `test/app.test.js` spouštějí server na lokálním portu `127.0.0.1:0` (ephemeral port).

---

## Přehled automatizovaných testů (27 scénářů)

### `test/password.test.js` (4 testy)

| # | Scénář | Testované chování | Očekávaný výsledek |
|---|--------|-------------------|--------------------|
| 1 | Hashování a ověření hesla | `hashPassword` vytvoří hash `scrypt$<salt>$<key>`, `verifyPassword` ověří správné a chybné heslo | Formát `scrypt$...`, správné `true`, chybné `false` |
| 2 | Unikátní sůl | Opakované zavolání `hashPassword` pro stejné heslo | Dva různé hashe, oba projdou `verifyPassword` (`true`) |
| 3 | Poškozené/prázdné vstupy při ověření | Neplatný formát hashe, ne-hex klíč, prázdné heslo, `null` | Bezpečně vrátí `false` bez výjimky |
| 4 | Prázdné nebo ne-řetězcové heslo při hashování | `hashPassword("")`, `hashPassword(null)` | Odmítnuto s `TypeError` |

### `test/auth.test.js` (4 testy)

| # | Scénář | Testované chování | Očekávaný výsledek |
|---|--------|-------------------|--------------------|
| 5 | Podpis a ověření JWT | `signToken` + `verifyToken` s platným časem, po expiraci, se špatným tajným klíčem a s upraveným payloadem (změna role na `admin`) | Platný vrátí payload (`sub`, `role`, `exp`); expirovaný, jiný secret i podvržený vrátí `null` |
| 6 | Přihlášení přes `authService.login` | Platné údaje, chybné heslo a neznámý uživatel | Platné vrátí `Bearer` JWT (`expiresIn: 900`) a objekt `user` bez `passwordHash`; neplatné hodí `UnauthorizedError` (401) |
| 7 | Middleware `authenticate` | Platný `Authorization: Bearer <token>`, token v query parametru, schéma `Basic`, neplatný JWT | Platný nastaví `req.user` a zavolá `next()`; ostatní hodí `UnauthorizedError` (401) |
| 8 | Middleware `requireRole` | Uživatel s povolenou rolí (`admin`), nepovolenou rolí (`editor`) a chybějící `req.user` | Povolená role zavolá `next()`; cizí role `ForbiddenError` (403); bez identity `UnauthorizedError` (401) |

### `test/schemas.test.js` (4 testy)

| # | Scénář | Testované chování | Očekávaný výsledek |
|---|--------|-------------------|--------------------|
| 9 | Validace `createLoanSchema` | Platné `{ itemId: 2 }` vs. přidané `ownerId` / `userId` nebo string `"2"` | Platné projde; nepovolená pole (`.strict()`) a špatné typy selžou |
| 10 | Validace `createItemSchema` a `updateItemSchema` | Výchozí `description: ""`, prázdný/mezerový `name`, `total` mimo rozsah `1..100`, extra pole, prázdný `PATCH {}` | Platné projde; prázdný název, `total` 0/101, extra pole a prázdný patch selžou |
| 11 | Kompatibilita `itemSchema` se seedem | Parsování seed položky s `id`, `name`, `total` | Úspěšně zvaliduje a doplní `description: ""` |
| 12 | `loginSchema` a validace ID parametrů | Přihlášení s extra polem `role`, `numericIdParamSchema` (`"42"`, `"0"`, `"abc"`), `loanIdParamSchema` (24znakový hex vs. krátký/ne-hex) | Platné projde (`"42"` → `42`); nepovolená pole a neplatné ID formáty selžou |

### `test/itemService.test.js` (3 testy)

| # | Scénář | Testované chování | Očekávaný výsledek |
|---|--------|-------------------|--------------------|
| 13 | Výpočet `available` jen z aktivních výpůjček | Položka `total: 3`, 1 `active` a 1 `returned` výpůjčka přes `listItems` a `getItem` | `available === 2` (vrácená výpůjčka se neodečítá) |
| 14 | Ochrana při snižování `total` | `updateItem` na `total: 1` při 2 aktivních výpůjčkách vs. snížení přesně na `total: 2` | `total: 1` hodí `ConflictError` (409); `total: 2` projde s `available: 0` |
| 15 | Neexistující položka | `getItem`, `updateItem`, `listItemLoans` pro neexistující ID `99` | Všechny metody hodí `NotFoundError` (404) |

### `test/loanService.test.js` (5 testů)

| # | Scénář | Testované chování | Očekávaný výsledek |
|---|--------|-------------------|--------------------|
| 16 | Překročení limitu `total` | `createLoan` na položku s `total: 1`, která už má 1 aktivní výpůjčku | Hodí `ConflictError` (`ITEM_UNAVAILABLE`, 409), výpůjčka nevznikne a nezapíše se audit |
| 17 | Úspěšné vytvoření výpůjčky a audit | `createLoan` na dostupnou položku | Vznikne `active` výpůjčka a zapíše se auditní událost `loan.created` se správným `actorId` a `loanId` |
| 18 | Best-effort audit při výpadku | `auditRepository.append` vyhodí chybu během `createLoan` | Výpůjčka zůstane platná (`active`), chyba auditu se zaloguje přes `logger.error` |
| 19 | Stejná 404 pro cizí a neexistující výpůjčku | `getLoan` a `listLoanAudit` pro cizí výpůjčku (`bob` čte výpůjčku `alice`) vs. neexistující ID; čtení adminem | Pro `bob` identická `NotFoundError` (status, `code`, `message`); `admin` audit přečte |
| 20 | Vrácení výpůjčky a dvojité vrácení | Cizí vrácení (`bob`), první vrácení vlastníkem (`alice`), opakované vrácení (`alice`) | Cizí → `NotFoundError` (404); první → `status: "returned"` + audit `loan.returned`; druhé → `ConflictError` (`ALREADY_RETURNED`, 409) bez dalšího auditu |

### `test/app.test.js` (7 HTTP integračních testů)

| # | Scénář | Testované chování | Očekávaný výsledek |
|---|--------|-------------------|--------------------|
| 21 | Veřejné endpointy `/health` a `/auth/login` | `GET /health` (OK i výpadek MongoDB), platný login, špatné heslo, neznámý uživatel | `/health` 200 nebo 503; platný login 200 (`Bearer`, bez `passwordHash`); chybné údaje 401 `UNAUTHORIZED` |
| 22 | Nepřihlášený přístup | `GET /items`, `GET /auth/me` bez hlavičky, neplatný JWT, token předaný v query `?token=...` | Vždy 401 `UNAUTHORIZED` |
| 23 | Zakázané role (RBAC) | `viewer` vytváří výpůjčku; `editor` vytváří/upravuje položku nebo čte `/items/:id/loans`; `admin` vytváří/vrací výpůjčku nebo čte `GET /loans` | Vždy 403 `FORBIDDEN` |
| 24 | Neplatné vstupy a neexistující routa | Extra pole `ownerId`, neplatný formát loan/item ID, prázdný `PATCH {}`, nevalidní JSON, neznámá cesta | Neplatné vstupy/JSON → 400 `VALIDATION_ERROR`; neznámá cesta → 404 `NOT_FOUND` |
| 25 | Cizí vs. neexistující výpůjčka přes HTTP | `bob` volá `GET /loans/:id`, `POST /loans/:id/return` a `GET /loans/:id/audit` na výpůjčku `alice` vs. neexistující ID | Pro oba případy bitově shodná odpověď 404 `NOT_FOUND` |
| 26 | Kompletní tok role `editor` | `login` → `/auth/me` → `/items` → `/items/1` → `POST /loans` (201) → `GET /loans` → druhý `POST /loans` (409) → `return` (200) → druhé `return` (409) → `audit` (200) | Všechny stavy odpovídají pravidlům; audit obsahuje `["loan.created", "loan.returned"]` v chronologickém pořadí |
| 27 | Kompletní tok role `admin` | `POST /items` (201) → 2 výpůjčky editory → `PATCH /items/:id` s `total: 1` (409) → `PATCH` s `total: 3` (200) → `GET /items/:id/loans` → čtení cizí výpůjčky a jejího auditu | Snížení pod aktivní odmítnuto 409 `TOTAL_BELOW_ACTIVE_LOANS`; platná úprava 200 (`available: 1`); admin vidí výpůjčky i audit |

---

## Koncový ruční průchod proti skutečným DB (PostgreSQL + MongoDB)

> **Stav:** Připraveno ke spuštění a doplnění živých výstupů po sloučení databázových repositories Fáze 2 (Samir) do větve `main`.

### Předpoklady
1. `docker compose up -d --wait` (obě DB `healthy`)
2. `npm run db:init` (čisté schéma `vypujcky` v PostgreSQL, čisté kolekce `loans` a `audit_events` + indexy v MongoDB, seed účtů a položek včetně položky s `total = 1`)
3. `npm start` (API naslouchá na `http://localhost:3000`)

### Kroky průchodu

| Krok | Požadavek | Očekávaný výsledek | Skutečný výsledek (doplnit po spuštění) |
|------|-----------|--------------------|-----------------------------------------|
| 1. Přihlášení | `POST /auth/login` jako `alice` / `demo-pass` | `200 OK`, vrácen `accessToken` (`Bearer`, expirace 900 s) | _Čeká na merge DB vrstvy Fáze 2_ |
| 2. Katalog | `GET /items` s hlavičkou `Authorization: Bearer <TOKEN>` | `200 OK`, seznam položek včetně položky s `total: 1, available: 1` | _Čeká na merge DB vrstvy Fáze 2_ |
| 3. Výpůjčka posledního kusu | `POST /loans` s `{"itemId": <ID_POLOZKY_S_TOTAL_1>}` | `201 Created`, `status: "active"`, `ownerId` = ID `alice` | _Čeká na merge DB vrstvy Fáze 2_ |
| 4. Další pokus na stejnou položku | Opakovat `POST /loans` se stejným `itemId` | `409 Conflict`, `error.code: "ITEM_UNAVAILABLE"` | _Čeká na merge DB vrstvy Fáze 2_ |
| 5. Vrácení výpůjčky | `POST /loans/<LOAN_ID>/return` | `200 OK`, `status: "returned"` (a položka má opět `available: 1`) | _Čeká na merge DB vrstvy Fáze 2_ |
| 6. Audit výpůjčky | `GET /loans/<LOAN_ID>/audit` | `200 OK`, 2 události od nejstarší: `loan.created`, `loan.returned` | _Čeká na merge DB vrstvy Fáze 2_ |

### Záznam živého běhu (doplnit po sloučení)
```text
# Sem vložit zkrácený výstup curl průchodu a výsledek scripts/concurrency-check.js
```
