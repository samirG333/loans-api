import { readFileSync } from "node:fs";
import { Router } from "express";
import swaggerUi from "swagger-ui-express";
import { parse } from "yaml";

const specUrl = new URL("../docs/openapi.yaml", import.meta.url);

// Serves the OpenAPI spec (docs/openapi.yaml) as an interactive Swagger UI page at /docs.
// The page is public: it only describes the API, it does not expose any data.
export function createDocsRouter() {
  const spec = parse(readFileSync(specUrl, "utf8"));
  const router = Router();

  router.use("/docs", swaggerUi.serve, swaggerUi.setup(spec, { customSiteTitle: "Vypujcky API docs" }));

  return router;
}
