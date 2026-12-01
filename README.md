# Výpůjčky API

Lokální backend půjčovny vybavení. Uživatelé a položky jsou v PostgreSQL, výpůjčky v MongoDB.

## Spuštění

Potřebuješ Node.js 24 a Docker Desktop. Příkazy spouštěj ze složky `vypujcky-api`:

```bash
npm install
cp .env.example .env
 docker compose up -d --wait
npm run db:init
npm start
```

Konfigurace je v `.env`: `PORT`, `PG_URL`, `MONGO_URL` podle `.env.example`.
`npm run db:init` obnoví seed (Alice 1, Bob 2; Projektor 1 se 2 kusy, Kamera 2 s 1 kusem) a smaže všechny výpůjčky.
Testy: `npm test`. Zastavení databází: `docker compose stop`.

## Endpointy

Základní adresa: `http://localhost:3000`. Odpovědi jsou JSON.

| Metoda a cesta | Co dělá | Úspěšná odpověď |
|---|---|---|
| `GET /health` | Ověří obě databáze. | **200**: `{"status":"ok","postgres":"ok","mongo":"ok"}` |
| `GET /items` | Zobrazí katalog a volné kusy. | **200**: pole položek s `id`, `name`, `total`, `available`. |
| `POST /loans` | Vypůjčí jeden kus. Tělo: `{"userId":1,"itemId":2}`. | **201**: objekt s `id`, `userId`, `itemId`, `createdAt`. ID a čas určuje server. |
| `GET /users/1/loans` | Zobrazí výpůjčky uživatele 1 od nejnovějších. Číslo lze změnit. | **200**: pole výpůjček s `id`, `userId`, `itemId`, `createdAt`; bez výpůjček `[]`. |

## Testování v Postmanu

Nech běžet `npm start`. Pro každý požadavek vyber metodu, zadej celou adresu a klikni na **Send**.

1. `GET http://localhost:3000/health` → **200**, obě databáze `ok`.
2. `GET http://localhost:3000/items` → **200**, po inicializaci Projektor `available: 2`, Kamera `available: 1`.
3. `POST http://localhost:3000/loans` → vyber **Body → raw → JSON** a vlož:

   ```json
   { "userId": 1, "itemId": 2 }
   ```

   Očekávej **201** a vytvořenou výpůjčku. Postman má posílat `Content-Type: application/json`.
4. Stejný POST odešli znovu → **409**, Kamera už není volná.
5. `GET http://localhost:3000/users/1/loans` → **200**, pole s vytvořenou výpůjčkou.
6. `GET http://localhost:3000/items` → Kamera má `available: 0`.

## Chyby

Tvar odpovědi: `{"error":{"code":"ITEM_UNAVAILABLE","message":"Položka 2 není dostupná"}}`.

| Status | Kód | Příklad |
|---|---|---|
| **400** | `VALIDATION_ERROR` | ID není kladné celé číslo nebo tělo není platný JSON. |
| **404** | `NOT_FOUND` | Uživatel nebo položka neexistuje. |
| **409** | `ITEM_UNAVAILABLE` | Všechny kusy jsou vypůjčené. |

`GET /health` vrací **503**, pokud některá databáze neodpovídá; její stav bude `error`.
