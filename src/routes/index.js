import { Router } from "express";
import { requireRole } from "../auth/middleware.js";
import { ValidationError } from "../errors.js";
import {
  createItemSchema,
  createLoanSchema,
  loanIdParamSchema,
  loginSchema,
  numericIdParamSchema,
  updateItemSchema,
} from "../schemas.js";

function parse(schema, input) {
  const result = schema.safeParse(input);
  if (!result.success) {
    const message = result.error.issues
      .map((issue) => (issue.path.length ? `${issue.path.join(".")}: ${issue.message}` : issue.message))
      .join("; ");
    throw new ValidationError(message);
  }
  return result.data;
}

export function createRouter({
  authService,
  itemService,
  loanService,
  auditService,
  authenticate,
  healthChecks = {},
}) {
  const router = Router();

  router.get("/health", async (req, res) => {
    const entries = await Promise.all(
      Object.entries(healthChecks).map(async ([name, check]) => {
        try {
          await check();
          return [name, "ok"];
        } catch {
          return [name, "error"];
        }
      }),
    );
    const allOk = entries.every(([, state]) => state === "ok");
    res.status(allOk ? 200 : 503).json({ status: allOk ? "ok" : "error", ...Object.fromEntries(entries) });
  });

  router.post("/auth/login", async (req, res) => {
    const input = parse(loginSchema, req.body ?? {});
    res.status(200).json(await authService.login(input));
  });

  router.get("/auth/me", authenticate, async (req, res) => {
    res.status(200).json(await authService.getCurrentUser(req.user.id));
  });

  router.get("/items", authenticate, requireRole("editor", "viewer", "admin"), async (req, res) => {
    res.status(200).json(await itemService.listItems());
  });

  router.get("/items/:id", authenticate, requireRole("editor", "viewer", "admin"), async (req, res) => {
    const itemId = parse(numericIdParamSchema, req.params.id);
    res.status(200).json(await itemService.getItem(itemId));
  });

  router.post("/items", authenticate, requireRole("admin"), async (req, res) => {
    const input = parse(createItemSchema, req.body ?? {});
    res.status(201).json(await itemService.createItem(input));
  });

  router.patch("/items/:id", authenticate, requireRole("admin"), async (req, res) => {
    const itemId = parse(numericIdParamSchema, req.params.id);
    const input = parse(updateItemSchema, req.body ?? {});
    res.status(200).json(await itemService.updateItem(itemId, input));
  });

  router.get("/items/:id/loans", authenticate, requireRole("admin"), async (req, res) => {
    const itemId = parse(numericIdParamSchema, req.params.id);
    res.status(200).json(await itemService.listItemLoans(itemId));
  });

  router.post("/loans", authenticate, requireRole("editor"), async (req, res) => {
    const input = parse(createLoanSchema, req.body ?? {});
    res.status(201).json(await loanService.createLoan({ ownerId: req.user.id, itemId: input.itemId }));
  });

  router.get("/loans", authenticate, requireRole("editor", "viewer"), async (req, res) => {
    res.status(200).json(await loanService.listOwnLoans(req.user.id));
  });

  router.get("/loans/:id", authenticate, requireRole("editor", "viewer", "admin"), async (req, res) => {
    const loanId = parse(loanIdParamSchema, req.params.id);
    res.status(200).json(await loanService.getLoan(loanId, req.user));
  });

  router.post("/loans/:id/return", authenticate, requireRole("editor"), async (req, res) => {
    const loanId = parse(loanIdParamSchema, req.params.id);
    res.status(200).json(await loanService.returnLoan(loanId, req.user));
  });

  router.get("/loans/:id/audit", authenticate, requireRole("editor", "viewer", "admin"), async (req, res) => {
    const loanId = parse(loanIdParamSchema, req.params.id);
    res.status(200).json(await auditService.listLoanAudit(loanId, req.user));
  });

  return router;
}
