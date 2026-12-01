import { randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";

const scryptAsync = promisify(scrypt);
const ALGORITHM = "scrypt";
const SALT_BYTES = 16;
const KEY_LENGTH = 64;

export async function hashPassword(password) {
  if (typeof password !== "string" || password.length === 0) {
    throw new TypeError("Password must be a non-empty string");
  }

  const salt = randomBytes(SALT_BYTES).toString("hex");
  const derivedKey = await scryptAsync(password, salt, KEY_LENGTH);
  return `${ALGORITHM}$${salt}$${derivedKey.toString("hex")}`;
}

export async function verifyPassword(password, storedHash) {
  if (typeof password !== "string" || typeof storedHash !== "string") {
    return false;
  }

  const parts = storedHash.split("$");
  if (parts.length !== 3) {
    return false;
  }

  const [algorithm, salt, expectedHex] = parts;
  if (algorithm !== ALGORITHM || !salt || !expectedHex) {
    return false;
  }

  const expectedKey = Buffer.from(expectedHex, "hex");
  if (expectedKey.length !== KEY_LENGTH || expectedKey.toString("hex") !== expectedHex.toLowerCase()) {
    return false;
  }

  const actualKey = await scryptAsync(password, salt, KEY_LENGTH);
  return timingSafeEqual(actualKey, expectedKey);
}
