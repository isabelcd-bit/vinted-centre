import crypto from "crypto";
import { cookies } from "next/headers";

const COOKIE = "vcc_auth";

export function authEnabled(): boolean {
  return Boolean(process.env.APP_PASSWORD);
}

export function checkPassword(pw: string): boolean {
  const expected = process.env.APP_PASSWORD || "";
  const a = crypto.createHash("sha256").update(pw).digest("hex");
  const b = crypto.createHash("sha256").update(expected).digest("hex");
  return a === b && expected.length > 0;
}

export function sessionValid(): boolean {
  if (!authEnabled()) return true;
  const expected = crypto.createHash("sha256").update(process.env.APP_PASSWORD!).digest("hex");
  const actual = cookies().get(COOKIE)?.value || "";
  return actual === expected;
}

export function setSessionCookie() {
  const expected = crypto.createHash("sha256").update(process.env.APP_PASSWORD!).digest("hex");
  cookies().set(COOKIE, expected, { httpOnly: true, sameSite: "lax", path: "/", maxAge: 60 * 60 * 24 * 30 });
}

export function clearSessionCookie() {
  cookies().delete(COOKIE);
}
