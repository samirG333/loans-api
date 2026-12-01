import express from "express";
import { AppError } from "./errors.js";
import { createRouter } from "./routes/index.js";
import { createItemService } from "./services/itemService.js";
import { createLoanService } from "./services/loanService.js";

// Repositories a health checky přicházejí zvenku (server.js), takže app jde spustit i s fake daty.
export function createApp({ userRepository, itemRepository, loanRepository, healthChecks }) {
  const itemService = createItemService({ itemRepository, loanRepository });
  const loanService = createLoanService({ userRepository, itemRepository, loanRepository });

  const app = express();
  app.use(express.json());
  app.use(createRouter({ itemService, loanService, healthChecks }));

  app.use((req, res) => {
    res.status(404).json({ error: { code: "NOT_FOUND", message: `${req.method} ${req.path} neexistuje` } });
  });

  // Express 5 sem pošle i chyby z async handlerů.
  app.use((err, req, res, next) => {
    if (err instanceof AppError) {
      return res.status(err.status).json({ error: { code: err.code, message: err.message } });
    }
    if (err.type === "entity.parse.failed") {
      return res.status(400).json({ error: { code: "VALIDATION_ERROR", message: "Tělo požadavku není platný JSON" } });
    }
    console.error(err);
    res.status(500).json({ error: { code: "INTERNAL_ERROR", message: "Interní chyba serveru" } });
  });

  return app;
}
