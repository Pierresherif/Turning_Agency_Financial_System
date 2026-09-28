import { describe, expect, it } from "vitest";
import { appRouter } from "./routers";
import { COOKIE_NAME } from "../shared/const";
import { LOCAL_SESSION_COOKIE } from "./_core/localAuth";
import type { TrpcContext } from "./_core/context";

type CookieCall = {
  name: string;
  options: Record<string, unknown>;
};

type AuthenticatedUser = NonNullable<TrpcContext["user"]>;

function createAuthContext(): { ctx: TrpcContext; clearedCookies: CookieCall[] } {
  const clearedCookies: CookieCall[] = [];

  const user: AuthenticatedUser = {
    id: 1,
    openId: "sample-user",
    email: "sample@example.com",
    name: "Sample User",
    loginMethod: "manus",
    role: "user",
    createdAt: new Date(),
    updatedAt: new Date(),
    lastSignedIn: new Date(),
  };

  const ctx: TrpcContext = {
    user,
    req: {
      protocol: "https",
      headers: {},
    } as TrpcContext["req"],
    res: {
      clearCookie: (name: string, options: Record<string, unknown>) => {
        clearedCookies.push({ name, options });
      },
    } as TrpcContext["res"],
  };

  return { ctx, clearedCookies };
}

describe("auth.logout", () => {
  it("clears both the OAuth and local session cookies with correct, browser-valid options", async () => {
    const { ctx, clearedCookies } = createAuthContext();
    const caller = appRouter.createCaller(ctx);

    const result = await caller.auth.logout();

    expect(result).toEqual({ success: true });
    expect(clearedCookies).toHaveLength(2);

    const oauthCookie = clearedCookies.find(c => c.name === COOKIE_NAME);
    const localCookie = clearedCookies.find(c => c.name === LOCAL_SESSION_COOKIE);
    expect(oauthCookie).toBeDefined();
    expect(localCookie).toBeDefined();

    // Cross-origin hosted-OAuth cookie: SameSite=None requires Secure.
    expect(oauthCookie!.options).toMatchObject({
      maxAge: -1,
      secure: true,
      sameSite: "none",
      httpOnly: true,
      path: "/",
    });

    // Same-origin local login cookie: SameSite=Lax works over both http and
    // https, and — unlike SameSite=None — doesn't require Secure, so it isn't
    // silently dropped by the browser when the app runs on plain http://localhost.
    expect(localCookie!.options).toMatchObject({
      maxAge: -1,
      sameSite: "lax",
      httpOnly: true,
      path: "/",
    });
  });
});
