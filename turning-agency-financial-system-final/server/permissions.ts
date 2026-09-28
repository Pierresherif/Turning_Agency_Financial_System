/**
 * Server-side mirror of client/src/lib/permissions.ts. Kept in sync manually
 * (small, stable list) since client code can't be imported into the server
 * bundle. This is what actually protects each endpoint — the client-side
 * copy only controls what's shown in the sidebar for convenience.
 */
export type Role = "admin" | "finance" | "account_manager" | "sales" | "management" | "user";

const ALL_PAGES = ["Overview", "Clients", "Projects", "Claims", "Collections", "Expenses", "Employees", "Reports", "Settings"] as const;
export type PageName = (typeof ALL_PAGES)[number];

const PERMISSIONS: Record<Role, PageName[]> = {
  admin: [...ALL_PAGES],
  finance: ["Overview", "Clients", "Projects", "Claims", "Collections", "Expenses", "Employees", "Reports"],
  account_manager: ["Overview", "Clients", "Projects", "Claims", "Reports"],
  sales: ["Overview", "Clients", "Projects", "Reports"],
  management: ["Overview", "Clients", "Projects", "Reports"],
  user: ["Overview"],
};

export function canAccessPage(role: string | null | undefined, page: PageName): boolean {
  const perms = PERMISSIONS[(role as Role) in PERMISSIONS ? (role as Role) : "user"] ?? PERMISSIONS.user;
  return perms.includes(page);
}
