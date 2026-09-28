import { describe, expect, it } from "vitest";
import { appRouter } from "./routers";
import type { TrpcContext } from "./_core/context";

function createContext(): TrpcContext {
  return {
    user: { id: 1, openId: "finance-test", name: "Finance Test", email: "finance@example.com", loginMethod: "test", role: "admin", createdAt: new Date(), updatedAt: new Date(), lastSignedIn: new Date() },
    req: { protocol: "https", headers: {} } as TrpcContext["req"],
    res: {} as TrpcContext["res"],
  };
}

describe("finance router", () => {
  it("exposes a numeric dashboard summary contract", async () => {
    const result = await appRouter.createCaller(createContext()).finance.summary();
    expect(result).toEqual(expect.objectContaining({ revenue: expect.any(Number), collected: expect.any(Number), outstanding: expect.any(Number), expenses: expect.any(Number), projects: expect.any(Number), clients: expect.any(Number), overdue: expect.any(Number), collectionRate: expect.any(Number) }));
  });

  it("exposes all core finance resources", () => {
    const finance = appRouter._def.procedures;
    expect(finance).toHaveProperty("finance.summary");
    expect(finance).toHaveProperty("finance.clients");
    expect(finance).toHaveProperty("finance.projects");
    expect(finance).toHaveProperty("finance.claims");
    expect(finance).toHaveProperty("finance.collections");
    expect(finance).toHaveProperty("finance.expenses");
    expect(finance).toHaveProperty("finance.approveClaim");
  });
});
