import { Router } from "express";
import { ValidationError } from "../errors.js";
import { createLoanSchema, userIdParamSchema } from "../schemas.js";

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

export function createRouter({ itemService, loanService, healthChecks }) {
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

  router.get("/items", async (req, res) => {
    res.json(await itemService.listItems());
  });

  router.post("/loans", async (req, res) => {
    const input = parse(createLoanSchema, req.body ?? {});
    res.status(201).json(await loanService.createLoan(input));
  });

  router.get("/users/:userId/loans", async (req, res) => {
    const userId = parse(userIdParamSchema, req.params.userId);
    res.json(await loanService.listUserLoans(userId));
  });

  return router;
}
