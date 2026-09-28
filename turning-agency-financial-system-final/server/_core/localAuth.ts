/**
 * Session handling for the local (no hosted OAuth) login flow.
 *
 * A signed JWT is stored in its own cookie (separate from the OAuth session
 * cookie, so the two flows never collide). The signing secret is generated
 * once and stored in the database, so sessions survive restarts but not a
 * fresh install.
 */
import { parse as parseCookieHeader } from "cookie";
import type { CookieOptions, Request, Response } from "express";
import crypto from "node:crypto";
import { SignJWT, jwtVerify } from "jose";
import * as db from "../db";

export const LOCAL_SESSION_COOKIE = "ta_local_session";
const SESSION_TTL_SECONDS = 60 * 60 * 24 * 30; // 30 days

let cachedSecret: Uint8Array | null = null;

function getSecret(): Uint8Array {
  if (cachedSecret) return cachedSecret;
  const hex = db.getOrCreateAppSetting("localSessionSecret", () => crypto.randomBytes(32).toString("hex"));
  cachedSecret = new TextEncoder().encode(hex);
  return cachedSecret;
}

/**
 * The local login cookie is always same-origin (this app talking to its own
 * API on the same host:port), unlike the hosted-OAuth cookie which needs
 * SameSite=None for its cross-origin redirect flow. `SameSite=None` REQUIRES
 * `Secure`, and this app is normally reached over plain http://localhost —
 * browsers silently drop such a cookie entirely, which would make the whole
 * login screen appear to work (the server responds fine) while no browser
 * ever actually keeps the session. `Lax` is the correct, standard choice for
 * a same-origin cookie and works over both http and https.
 */
function localCookieOptions(req: Request): Pick<CookieOptions, "httpOnly" | "path" | "sameSite" | "secure"> {
  return {
    httpOnly: true,
    path: "/",
    sameSite: "lax",
    secure: req.protocol === "https",
  };
}

export async function issueLocalSession(userId: number, req: Request, res: Response) {
  const token = await new SignJWT({ uid: userId })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime(`${SESSION_TTL_SECONDS}s`)
    .sign(getSecret());
  res.cookie(LOCAL_SESSION_COOKIE, token, { ...localCookieOptions(req), maxAge: SESSION_TTL_SECONDS * 1000 });
}

export function clearLocalSession(req: Request, res: Response) {
  res.clearCookie(LOCAL_SESSION_COOKIE, { ...localCookieOptions(req), maxAge: -1 });
}

export async function resolveLocalSessionUser(req: Request) {
  const cookies = parseCookieHeader(req.headers.cookie ?? "");
  const token = cookies[LOCAL_SESSION_COOKIE];
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, getSecret(), { algorithms: ["HS256"] });
    const uid = payload.uid;
    if (typeof uid !== "number") return null;
    return db.getUserById(uid);
  } catch {
    return null;
  }
}
