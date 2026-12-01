import { ForbiddenError, UnauthorizedError } from "../errors.js";
import { verifyToken } from "./jwt.js";

const VALID_ROLES = new Set(["editor", "viewer", "admin"]);

export function createAuthenticate({ jwtSecret }) {
  return function authenticate(req, res, next) {
    const header = req.headers?.authorization;
    if (typeof header !== "string" || !header.startsWith("Bearer ")) {
      throw new UnauthorizedError("Missing or invalid Authorization header");
    }

    const token = header.slice("Bearer ".length).trim();
    if (!token || token.includes(" ")) {
      throw new UnauthorizedError("Missing or invalid Authorization header");
    }

    const payload = verifyToken(token, { secret: jwtSecret });
    if (
      !payload ||
      !Number.isInteger(payload.sub) ||
      payload.sub <= 0 ||
      typeof payload.displayName !== "string" ||
      !VALID_ROLES.has(payload.role)
    ) {
      throw new UnauthorizedError("Invalid or expired token");
    }

    req.user = {
      id: payload.sub,
      displayName: payload.displayName,
      role: payload.role,
    };

    next();
  };
}

export function requireRole(...allowedRoles) {
  return function authorize(req, res, next) {
    if (!req.user) {
      throw new UnauthorizedError("Authentication required");
    }
    if (!allowedRoles.includes(req.user.role)) {
      throw new ForbiddenError("Insufficient permissions");
    }
    next();
  };
}
