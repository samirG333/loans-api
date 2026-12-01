# Architektura – Výpůjčky API

## 1. Technologie a vrstvená architektura

Aplikace je REST API backend pro půjčovnu vybavení postavený na **Node.js 24 (ESM)** a **Express 5**:

- **Databáze:** PostgreSQL 17 (`pg`) a MongoDB 8 (`mongodb`)
- **Validace:** Zod 4 (`zod`) se striktními schématy (`.strict()`)
- **Bezpečnost a testy:** vestavěné moduly `node:crypto` (`scrypt`, HMAC-SHA256, `timingSafeEqual`) a `node:test` + `node:assert/strict` (bez externích auth/test knihoven)

Tok požadavku prochází přísně oddělenými vrstvami:

```text
HTTP klient
  → routes/index.js       (autentizace, RBAC, Zod validace vstupů a ID)
    → services/*          (aplikační pravidla, oprávnění nad daty, audit)
      → repositories/*    (čisté SQL / MongoDB dotazy bez byznys logiky)
        → PostgreSQL / MongoDB
```

**Dependency Injection:** Všechny služby (`createAuthService`, `createItemService`, `createLoanService`, `createAuditService`) i samotná aplikace (`createApp`) dostávají repositories jako parametry. V produkci (`src/server.js`) jsou napojené na skutečné DB klienty; v testech (`npm test`) se místo nich předávají in-memory fake repositories, takže všech 27 unit a HTTP integračních testů běží bez databáze a bez sítě.

---

## 2. Datový model a rozdělení SQL / MongoDB

| Entita | Úložiště | Atributy a poznámky |
|--------|----------|---------------------|
| `users` | PostgreSQL (schéma `vypujcky`) | `id`, `displayName`, `role` (`editor`/`viewer`/`admin`), `username` (UNIQUE), `passwordHash` – pevná struktura, `CHECK` omezení |
| `items` | PostgreSQL (schéma `vypujcky`) | `id`, `name` (1–120 znaků, ne jen mezery), `description` (max 1000), `total` (`CHECK 1..100`) |
| `loans` | MongoDB (DB `vypujcky`, kolekce `loans`) | `id` (24znakový hex z `_id`), `itemId`, `ownerId`, `status` (`active`/`returned`), `createdAt`; interní pole `slot` se ven nevrací |
| `audit_events` | MongoDB (DB `vypujcky`, kolekce `audit_events`) | `id`, `loanId`, `actorId`, `action` (`loan.created` / `loan.returned`), `at` – append-only záznamy |

**Mezidatabázové vazby:** Protože `users` a `items` žijí v PostgreSQL a `loans` / `audit_events` v MongoDB, referenční integritu (`ownerId`, `itemId`, `loanId`) nelze hlídat cizími klíči v jedné databázi. Ověřuje se v aplikační vrstvě (`loanService`, `itemService`, `auditService`) – před zápisem výpůjčky služba vždy ověří existenci uživatele a položky v PostgreSQL. Dostupnost `available = total − počet aktivních výpůjček` počítá `itemService`.

---

## 3. Atomicita limitu `total` a indexy

*(Databázová vrstva podle dohody v `TASKS.md`; konkrétní implementační detaily může upřesnit Samir v rámci DB repositories.)*

**Ochrana proti souběhu na poslední kus bez transakcí:**
Každá aktivní výpůjčka v MongoDB obsazuje číslo kusu `slot ∈ {1..total}`. Kolekce `loans` má unikátní **částečný index**:
- `{ itemId: 1, slot: 1 }` s `unique: true` a `partialFilterExpression: { status: "active" }`

`loanRepository.createIfAvailable({ ownerId, itemId, total })` postupně zkouší `insertOne` pro `slot = 1..total`. Chyba duplicitního klíče (Mongo kód `11000`) znamená, že daný kus je obsazený, a zkusí se další. Pokud jsou obsazené všechny sloty, vrátí `{ status: "unavailable" }` (HTTP `409 ITEM_UNAVAILABLE`). Při souběhu dvou požadavků na poslední volný kus pustí unikátní index právě jeden. Vrácení (`markReturned`) atomicky změní `status` z `active` na `returned`, dokument vypadne z částečného indexu a `slot` se uvolní.

**Přehled indexů a cena zápisů:**
- **MongoDB `loans`:**
  - `{ itemId: 1, slot: 1 }` (unique, partial `status: "active"`) – vynucení limitu `total` při souběhu
  - `{ ownerId: 1, createdAt: -1 }` – výpis vlastních výpůjček od nejnovějších (`GET /loans`)
  - `{ itemId: 1, status: 1 }` – rychlý počet aktivních výpůjček a seznam výpůjček položky
- **MongoDB `audit_events`:**
  - `{ loanId: 1, at: 1 }` – chronologický výpis auditu od nejstarší události
- **PostgreSQL:** primární klíče a `UNIQUE` na `users.username` (rychlé přihlášení)
- **Dopad na zápisy (trade-off):** každý `insertOne` nebo přechod `active → returned` aktualizuje všechny indexy kolekce `loans`, což mírně zpomaluje zápisy a zabírá více místa. V půjčovně výrazně převažuje čtení nad zápisy a unikátní částečný index je navíc přímo nositelem doménového pravidla.

---

## 4. Bezpečnost, autentizace a autorizace

- **Hesla (`src/auth/password.js`):** hashování přes `crypto.scrypt` s 16B náhodnou solí a 64B klíčem (`scrypt$<saltHex>$<keyHex>`), porovnání odolné proti časovým útokům přes `timingSafeEqual`. `passwordHash` se nikdy nevrací v odpovědích API ani neukládá do auditu.
- **JWT (`src/auth/jwt.js`):** podepsaný HMAC-SHA256 (`HS256`) klíčem `JWT_SECRET` z `.env`, krátká expirace 15 minut (`JWT_EXPIRES_IN_SECONDS=900`). Přijímá se výhradně v hlavičce `Authorization: Bearer <token>` (nikdy v URL/query). Odhlášení je bezstavové – klient token zahodí.
- **Public vs. Protected:** Veřejné jsou pouze `GET /health` (stav služby a DB) a `POST /auth/login` (získání tokenu). Všechny ostatní operace vyžadují platný JWT, protože i katalog a výpůjčky jsou v zadání vázané na přihlášenou roli.
- **RBAC matice:**
  - `editor`: čtení katalogu (`GET /items`, `GET /items/:id`), vlastní výpůjčky (`POST /loans`, `GET /loans`, `GET /loans/:id`, `POST /loans/:id/return`), vlastní audit (`GET /loans/:id/audit`)
  - `viewer`: čtení katalogu, výpis a detail vlastních výpůjček a jejich auditu (bez vytváření a vracení)
  - `admin`: čtení katalogu, správa položek (`POST /items`, `PATCH /items/:id`), přehled výpůjček položky (`GET /items/:id/loans`), čtení libovolné výpůjčky a jejího auditu (bez vytváření/vracení výpůjček)
- **Ochrana proti zjišťování existence cizích výpůjček:** pro běžného uživatele (`editor`, `viewer`) vrací přístup k cizí výpůjčce i k neexistující výpůjčce naprosto stejnou odpověď `404 NOT_FOUND` (`Loan not found`).
- **Validace vstupů (`src/schemas.js`):** všechna těla požadavků používají Zod `.strict()`, takže pokusy o podvržení polí jako `ownerId`, `userId` nebo `role` končí `400 VALIDATION_ERROR`. ID, vlastníka (`req.user.id`) i časové značky vždy určuje server.

---

## 5. Zpracování chyb a politika selhání auditu

- **Jednotný formát chyb (`src/app.js`, `src/errors.js`):** všechny chyby (včetně nevalidního JSON těla a neznámých cest) převádí centrální error middleware na `{ "error": { "code": "...", "message": "..." } }` se stavy `400`, `401`, `403`, `404`, `409` a `500` (bez úniku stack trace).
- **Politika zápisu auditu (`src/services/auditService.js`):** auditní událost (`loan.created`, `loan.returned`) se zapisuje **po** úspěšné změně výpůjčky v režimu *best-effort*. Pokud zápis do `audit_events` selže, výpůjčka zůstane platná, požadavek skončí úspěchem a chyba se zaznamená přes `logger.error`. Toto chování je zdokumentované jako známé omezení v `README.md`.
