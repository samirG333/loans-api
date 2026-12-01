# Výpůjčky API

Backend půjčovny vybavení v Node.js 24 (ESM) a Express 5 s autentizací přes JWT, rolovým řízením přístupu (RBAC) a auditním záznamem. Uživatelé a položky jsou uložené v PostgreSQL 17, výpůjčky a auditní události v MongoDB 8.

- OpenAPI specifikace: [`docs/openapi.yaml`](docs/openapi.yaml)
- Interaktivní dokumentace (Swagger UI): po `npm start` na <http://localhost:3000/docs> (tlačítkem **Authorize** zadejte token z `POST /auth/login`)
- Architektura a datová vrstva: [`architecture.md`](architecture.md)
- Přehled testovacích scénářů: [`unit-test-scenarios.md`](unit-test-scenarios.md)

## Spuštění z čisté kopie

Požadavky: **Node.js 24+** a **Docker Desktop** (s `docker compose`). Všechny příkazy spouštějte z kořenové složky repozitáře:

```bash
git clone https://github.com/samirG333/vypujcky-api.git
cd vypujcky-api
npm install
cp .env.example .env
```

V souboru `.env` nastavte vlastní tajný klíč `JWT_SECRET` (soubor `.env` je v `.gitignore` a nepatří do Gitu). Výchozí šablona `.env.example` obsahuje pouze lokální vývojové hodnoty a placeholder:

```dotenv
PORT=3000
PG_URL=postgres://student:workshop-only@127.0.0.1:55432/workshop
MONGO_URL=mongodb://student:workshop-only@127.0.0.1:27028/workshop?authSource=admin
JWT_SECRET=<nastavte-vlastni-nahodny-klic>
JWT_EXPIRES_IN_SECONDS=900
```

Spuštění databází, inicializace schématu + seed dat a start serveru:

```bash
docker compose up -d --wait
npm run db:init
npm start
```

Další příkazy:
- `npm test` – spustí všech 27 unit a HTTP integračních testů (bez nutnosti běžících databází)
- `docker compose stop` – zastaví databázové kontejnery

## Cvičné účty (seed)

`npm run db:init` vytvoří čisté schéma a vloží následující testovací účty (heslo je uložené jako `scrypt` hash s unikátní solí):

| Uživatelské jméno | Heslo | Role | Oprávnění |
|-------------------|-------|------|-----------|
| `alice` | `demo-pass` | `editor` | Katalog, vlastní výpůjčky (vytvoření, výpis, detail, vrácení), vlastní audit |
| `bob` | `demo-pass` | `editor` | Stejná jako `alice` (pro ověření izolace cizích výpůjček) |
| `viewer` | `demo-pass` | `viewer` | Pouze čtení katalogu, vlastních výpůjček a jejich auditu |
| `admin` | `demo-pass` | `admin` | Čtení katalogu, vytváření a úprava položek, výpůjčky položky, detail a audit libovolné výpůjčky |

## Autentizace a správa tokenu

- Přihlášení přes `POST /auth/login` vrací podepsaný **JWT (HS256)**.
- Token posílejte **výhradně v HTTP hlavičce** `Authorization: Bearer <token>` (token v URL/query parametru je vždy odmítnut s `401`).
- Platnost tokenu je **15 minut** (`JWT_EXPIRES_IN_SECONDS=900`). Server vždy ověřuje podpis i expiraci.
- **Odhlášení je bezstavové:** klient zahodí uložený token (server neudržuje seznam zneplatněných tokenů).

## Přehled endpointů

Základní adresa: `http://localhost:3000`. Kompletní kontrakty jsou v [`docs/openapi.yaml`](docs/openapi.yaml).

| Metoda | Cesta | Přístup | Povolené role | Popis |
|--------|-------|---------|---------------|-------|
| `GET` | `/health` | public | kdokoli | Stav API a obou databází (`200` / `503`) |
| `POST` | `/auth/login` | public | kdokoli | Přihlášení (`username`, `password`) → JWT (`200`) |
| `GET` | `/auth/me` | protected | `editor`, `viewer`, `admin` | Identita a role přihlášeného uživatele (`200`) |
| `GET` | `/items` | protected | `editor`, `viewer`, `admin` | Katalog položek včetně `available` (`200`) |
| `GET` | `/items/:id` | protected | `editor`, `viewer`, `admin` | Detail položky včetně `available` (`200`) |
| `POST` | `/items` | protected | `admin` | Vytvoření nové položky (`201`) |
| `PATCH` | `/items/:id` | protected | `admin` | Úprava položky; `total` nelze snížit pod počet aktivních výpůjček (`200`) |
| `GET` | `/items/:id/loans` | protected | `admin` | Výpůjčky dané položky od nejnovější (`200`) |
| `POST` | `/loans` | protected | `editor` | Vypůjčení 1 kusu; vlastníka určuje server z JWT (`201`) |
| `GET` | `/loans` | protected | `editor`, `viewer` | Vlastní výpůjčky od nejnovější (`200`) |
| `GET` | `/loans/:id` | protected | vlastník nebo `admin` | Detail výpůjčky; cizí/neexistující vrací shodně `404` (`200`) |
| `POST` | `/loans/:id/return` | protected | `editor` (vlastník) | Jednorázové vrácení aktivní výpůjčky `active` → `returned` (`200`) |
| `GET` | `/loans/:id/audit` | protected | vlastník nebo `admin` | Auditní události výpůjčky od nejstarší (`200`) |

## Ukázkový průchod přes `curl`

```bash
# 1. Přihlášení (uložení tokenu do proměnné)
TOKEN=$(curl -sS -X POST http://localhost:3000/auth/login \
  -H "Content-Type: application/json" \
  -d '{"username":"alice","password":"demo-pass"}' \
  | node -e 'const d = JSON.parse(require("fs").readFileSync(0,"utf8")); console.log(d.accessToken);')

# 2. Katalog položek (vyberte ID položky s total = 1, zde např. 2)
curl -sS http://localhost:3000/items \
  -H "Authorization: Bearer $TOKEN"

# 3. Výpůjčka posledního kusu -> 201 Created
LOAN_ID=$(curl -sS -X POST http://localhost:3000/loans \
  -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"itemId":2}' \
  | node -e 'const d = JSON.parse(require("fs").readFileSync(0,"utf8")); console.log(d.id);')

# 4. Druhý pokus na stejnou položku -> 409 ITEM_UNAVAILABLE
curl -i -sS -X POST http://localhost:3000/loans \
  -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"itemId":2}'

# 5. Vrácení výpůjčky -> 200 OK (opakovaný pokus vrátí 409 ALREADY_RETURNED)
curl -sS -X POST "http://localhost:3000/loans/$LOAN_ID/return" \
  -H "Authorization: Bearer $TOKEN"

# 6. Auditní záznam výpůjčky -> 200 OK (loan.created, loan.returned)
curl -sS "http://localhost:3000/loans/$LOAN_ID/audit" \
  -H "Authorization: Bearer $TOKEN"
```

## Jednotný formát chyb

Všechny chybové odpovědi API používají jednotný tvar:

```json
{
  "error": {
    "code": "ITEM_UNAVAILABLE",
    "message": "Item is not available"
  }
}
```

| HTTP status | Kód chyby | Význam |
|-------------|-----------|--------|
| `400` | `VALIDATION_ERROR` | Neplatný JSON, neplatný formát ID nebo nepovolené/chybné pole (Zod `.strict()`) |
| `401` | `UNAUTHORIZED` | Chybějící, neplatný nebo expirovaný JWT, případně chybné přihlašovací údaje |
| `403` | `FORBIDDEN` | Přihlášený uživatel nemá pro operaci požadovanou roli |
| `404` | `NOT_FOUND` | Neexistující cesta, položka, uživatel nebo cizí/neexistující výpůjčka |
| `409` | `ITEM_UNAVAILABLE` / `ALREADY_RETURNED` / `TOTAL_BELOW_ACTIVE_LOANS` | Porušení doménového pravidla (není volný kus, opakované vrácení, snížení `total` pod aktivní výpůjčky) |
| `500` | `INTERNAL_ERROR` | Neočekávaná interní chyba serveru |

`GET /health` při výpadku jedné nebo obou databází vrací `503` se stavem `{"status":"error","postgres":"...","mongo":"..."}`.

## Rozdělení práce

- **Samir:** databázová a datová vrstva – `compose.yaml`, `src/config.js`, `src/db/postgres.js`, `src/db/mongo.js`, `scripts/init-db.js` (schémata, `CHECK` pravidla, seed, MongoDB indexy), repositories (`userRepository`, `itemRepository`, `loanRepository` s atomickým přidělováním slotů, `auditRepository`), `scripts/concurrency-check.js` a sekce o datové vrstvě v dokumentaci.
- **Tomáš:** autentizace, doménová logika, HTTP vrstva a testy – `src/auth/password.js`, `src/auth/jwt.js`, `src/auth/middleware.js`, `src/errors.js`, `src/schemas.js`, služby (`authService`, `itemService`, `loanService`, `auditService`), `src/routes/index.js`, `src/app.js`, `src/server.js`, `docs/openapi.yaml`, automatizované testy (`test/*.test.js`) a dokumentace.
- **Společně:** návrh rozhraní repositories a API kontraktu, integrace vrstev, koncové ověření proti živým databázím a příprava prezentace.

## Použití AI

AI asistent byl použit jako podpora pro rychlé vygenerování kostry kódu, návrh a doplnění testovacích scénářů, code review (kontrola bezpečnostních a okrajových případů) a vysvětlení detailů (např. částečné unikátní indexy v MongoDB, `scrypt` a `timingSafeEqual`). Veškerý výsledný kód, schémata i dokumentaci oba členové týmu zkontrolovali, ověřili spuštěním testů a rozumí celému řešení.

## Ověření

- **Automatizované testy (`npm test`):** **27 / 27 testů prochází** (hesla, JWT, RBAC middleware, Zod schémata, `itemService`, `loanService`, `auditService` a kompletní HTTP toky přes `createApp` s fake repositories). Podrobnosti viz [`unit-test-scenarios.md`](unit-test-scenarios.md).
- **Ověření proti živým databázím a test souběhu (`scripts/concurrency-check.js`):** čeká na sloučení databázových repositories Fáze 2 od Samira; po sloučení bude proveden kompletní E2E průchod a výsledek doplněn do této sekce i do [`unit-test-scenarios.md`](unit-test-scenarios.md).

## Známá omezení

1. **Snížení `total` vs. souběžná výpůjčka:** `items.total` je v PostgreSQL a aktivní výpůjčky v MongoDB, takže neexistuje sdílená atomická transakce mezi `PATCH /items/:id` a `POST /loans`. Aplikace před snížením `total` kontroluje aktuální počet aktivních výpůjček, ale při přesném souběhu může vzniknout přechodný nesoulad.
2. **Best-effort auditní záznam:** auditní událost se zapisuje až po uložení výpůjčky bez distribuované transakce. Při výpadku zápisu do `audit_events` zůstane výpůjčka platná, chyba se zaloguje, ale auditní stopa může pro danou akci chybět.
3. **Bezstavové JWT nelze předčasně zneplatnit:** po odhlášení klient token zahodí, ale do vypršení expirace (15 min) zůstává kryptograficky platný.
4. **Bez stránkování a filtrování:** seznamy (`/items`, `/loans`, `/items/:id/loans`, `/loans/:id/audit`) vrací všechny odpovídající záznamy najednou, což stačí pro rozsah projektu, ale pro velká data by vyžadovalo paginaci.
