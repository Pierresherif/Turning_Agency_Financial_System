/**
 * What each role can see in the sidebar. This is a convenience/organization
 * layer, not a security boundary — every request in this build runs as the
 * one local operator, so anyone with access to the app can still reach the
 * underlying API directly. Enforcing this on the server too is the next step
 * once real per-person sign-in (OAuth) is switched on.
 */
export type Role = "admin" | "finance" | "account_manager" | "sales" | "management" | "user";

export const ROLE_LABEL: Record<Role, string> = {
  admin: "Admin",
  finance: "Finance",
  account_manager: "Account manager",
  sales: "Sales",
  management: "Management",
  user: "User",
};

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

export function allowedPages(role: string | undefined | null): PageName[] {
  return PERMISSIONS[(role as Role) in PERMISSIONS ? (role as Role) : "user"] ?? PERMISSIONS.user;
}

export function canSee(role: string | undefined | null, page: string): boolean {
  return allowedPages(role).includes(page as PageName);
}
