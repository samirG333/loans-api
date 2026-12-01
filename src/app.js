import express from "express";
import { createAuthenticate } from "./auth/middleware.js";
import { createDocsRouter } from "./docs.js";
import { AppError } from "./errors.js";
import { createRouter } from "./routes/index.js";
import { createAuditService } from "./services/auditService.js";
import { createAuthService } from "./services/authService.js";
import { createItemService } from "./services/itemService.js";
import { createLoanService } from "./services/loanService.js";

export function createApp({
  userRepository,
  itemRepository,
  loanRepository,
  auditRepository,
  healthChecks = {},
  jwtSecret,
  jwtExpiresInSeconds = 900,
  logger = console,
}) {
  const authService = createAuthService({ userRepository, jwtSecret, jwtExpiresInSeconds });
  const auditService = createAuditService({ auditRepository, loanRepository, logger });
  const itemService = createItemService({ itemRepository, loanRepository });
  const loanService = createLoanService({
    userRepository,
    itemRepository,
    loanRepository,
    auditRepository,
    auditService,
    logger,
  });
  const authenticate = createAuthenticate({ jwtSecret });

  const app = express();
  app.use(express.json());
  app.use(createDocsRouter());
  app.use(
    createRouter({
      authService,
      itemService,
      loanService,
      auditService,
      authenticate,
      healthChecks,
    }),
  );

  app.use((req, res) => {
    res.status(404).json({ error: { code: "NOT_FOUND", message: `${req.method} ${req.path} not found` } });
  });

  app.use((err, req, res, next) => {
    if (err instanceof AppError) {
      return res.status(err.status).json({ error: { code: err.code, message: err.message } });
    }
    if (err.type === "entity.parse.failed") {
      return res
        .status(400)
        .json({ error: { code: "VALIDATION_ERROR", message: "Request body is not valid JSON" } });
    }
    logger.error(err);
    res.status(500).json({ error: { code: "INTERNAL_ERROR", message: "Internal server error" } });
  });

  return app;
}
