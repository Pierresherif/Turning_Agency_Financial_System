import type { CreateExpressContextOptions } from "@trpc/server/adapters/express";
import type { User } from "../../drizzle/schema";
import { resolveLocalSessionUser } from "./localAuth";
import { ENV } from "./env";
import { sdk } from "./sdk";

/**
 * When the app runs on a laptop (no hosted OAuth portal configured), sign-in
 * goes through the local login screen (name + password) instead of the
 * hosted OAuth flow. As soon as OAUTH_SERVER_URL + VITE_APP_ID are set, the
 * real login flow takes over.
 */
const LOCAL_MODE = !ENV.oAuthServerUrl || !ENV.appId;

export type TrpcContext = {
  req: CreateExpressContextOptions["req"];
  res: CreateExpressContextOptions["res"];
  user: User | null;
};

export async function createContext(
  opts: CreateExpressContextOptions
): Promise<TrpcContext> {
  let user: User | null = null;

  try {
    user = await sdk.authenticateRequest(opts.req);
  } catch (error) {
    // Authentication is optional for public procedures.
    user = null;
  }

  if (!user && LOCAL_MODE) {
    user = await resolveLocalSessionUser(opts.req);
  }

  return {
    req: opts.req,
    res: opts.res,
    user,
  };
}
