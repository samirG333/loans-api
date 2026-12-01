import { createHmac, timingSafeEqual } from "node:crypto";

const BASE64URL_RE = /^[A-Za-z0-9_-]+$/;

function encodeBase64Url(value) {
  return Buffer.from(JSON.stringify(value), "utf8").toString("base64url");
}

function decodeBase64Url(segment) {
  return JSON.parse(Buffer.from(segment, "base64url").toString("utf8"));
}

function createSignature(signingInput, secret) {
  return createHmac("sha256", secret).update(signingInput).digest("base64url");
}

export function signToken(
  payload,
  { secret, expiresInSeconds = 900, nowSeconds = Math.floor(Date.now() / 1000) } = {},
) {
  if (typeof secret !== "string" || secret.length === 0) {
    throw new Error("JWT secret is required");
  }
  if (!Number.isInteger(expiresInSeconds) || expiresInSeconds <= 0) {
    throw new Error("expiresInSeconds must be a positive integer");
  }

  const header = { alg: "HS256", typ: "JWT" };
  const claims = {
    ...payload,
    iat: nowSeconds,
    exp: nowSeconds + expiresInSeconds,
  };

  const signingInput = `${encodeBase64Url(header)}.${encodeBase64Url(claims)}`;
  const signature = createSignature(signingInput, secret);
  return `${signingInput}.${signature}`;
}

export function verifyToken(
  token,
  { secret, nowSeconds = Math.floor(Date.now() / 1000) } = {},
) {
  if (typeof token !== "string" || typeof secret !== "string" || secret.length === 0) {
    return null;
  }

  const parts = token.split(".");
  if (parts.length !== 3) {
    return null;
  }

  const [encodedHeader, encodedPayload, encodedSignature] = parts;
  if (
    !BASE64URL_RE.test(encodedHeader) ||
    !BASE64URL_RE.test(encodedPayload) ||
    !BASE64URL_RE.test(encodedSignature)
  ) {
    return null;
  }

  const expectedSignature = createSignature(`${encodedHeader}.${encodedPayload}`, secret);
  const actualBuf = Buffer.from(encodedSignature, "utf8");
  const expectedBuf = Buffer.from(expectedSignature, "utf8");
  if (actualBuf.length !== expectedBuf.length || !timingSafeEqual(actualBuf, expectedBuf)) {
    return null;
  }

  let header;
  let payload;
  try {
    header = decodeBase64Url(encodedHeader);
    payload = decodeBase64Url(encodedPayload);
  } catch {
    return null;
  }

  if (!header || typeof header !== "object" || header.alg !== "HS256" || header.typ !== "JWT") {
    return null;
  }

  if (!payload || typeof payload !== "object" || typeof payload.exp !== "number") {
    return null;
  }

  if (payload.exp <= nowSeconds) {
    return null;
  }

  return payload;
}
