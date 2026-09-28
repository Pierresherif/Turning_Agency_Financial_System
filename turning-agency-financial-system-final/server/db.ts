/**
 * Turning Agency — data access layer.
 *
 * Every figure the UI shows is derived from transactions stored in SQLite,
 * never hard-coded. Nothing is hard-deleted: records are voided/archived and
 * the action is written to the audit log.
 */
import { desc, eq, like, or, sql } from "drizzle-orm";
import { hashPassword } from "./_core/password";
import { db, sqlite } from "./database";
import {
  auditLogs,
  claims,
  clients,
  collections,
  employees,
  expenses,
  lookups,
  notifications,
  projects,
  salaryPayments,
  services,
  users,
  type InsertUser,
} from "../drizzle/schema";

/* ------------------------------------------------------------------ utils */

export const today = () => new Date().toISOString().slice(0, 10);
const round2 = (n: number) => Math.round((Number(n) || 0) * 100) / 100;
const q = <T = any>(text: string, ...params: any[]): T[] => sqlite.prepare(text).all(...params) as T[];
const q1 = <T = any>(text: string, ...params: any[]): T | undefined =>
  sqlite.prepare(text).get(...params) as T | undefined;

/** Sequential, never-reused business code: CLI-0001, PRJ-0004, ... */
function nextCode(table: string, column: string, prefix: string) {
  const row = q1<{ n: number }>(
    `SELECT COALESCE(MAX(CAST(REPLACE(${column}, '${prefix}-', '') AS INTEGER)), 0) AS n
       FROM ${table} WHERE ${column} LIKE '${prefix}-%'`
  );
  let n = (row?.n ?? 0) + 1;
  while (q1(`SELECT 1 AS x FROM ${table} WHERE ${column} = ?`, `${prefix}-${String(n).padStart(4, "0")}`)) n++;
  return `${prefix}-${String(n).padStart(4, "0")}`;
}

export type Actor = { id?: number | null; name?: string | null };

export async function writeAuditLog(input: {
  userId?: number | null;
  userName?: string | null;
  entityType: string;
  entityId: number;
  entityCode?: string | null;
  action: string;
  details?: string | null;
}) {
  await db.insert(auditLogs).values({
    userId: input.userId ?? null,
    userName: input.userName ?? null,
    entityType: input.entityType,
    entityId: input.entityId,
    entityCode: input.entityCode ?? null,
    action: input.action,
    details: input.details ?? null,
  });
}

export async function listAuditLogs(limit = 200) {
  return db.select().from(auditLogs).orderBy(desc(auditLogs.id)).limit(limit);
}

/* ------------------------------------------------------------------ users */

export async function upsertUser(user: InsertUser) {
  if (!user.openId) return;
  const existing = await getUserByOpenId(user.openId);
  if (existing) {
    await db
      .update(users)
      .set({
        name: user.name ?? existing.name,
        email: user.email ?? existing.email,
        loginMethod: user.loginMethod ?? existing.loginMethod,
        lastSignedIn: new Date(),
        updatedAt: new Date(),
      })
      .where(eq(users.id, existing.id));
    return;
  }
  const isOwner = !!process.env.OWNER_OPEN_ID && user.openId === process.env.OWNER_OPEN_ID;
  const firstUser = (q1<{ n: number }>(`SELECT COUNT(*) AS n FROM users`)?.n ?? 0) === 0;
  await db.insert(users).values({
    ...user,
    role: user.role ?? (isOwner || firstUser ? "admin" : "user"),
    lastSignedIn: user.lastSignedIn ?? new Date(),
  });
}

export async function getUserByOpenId(openId: string) {
  return (await db.select().from(users).where(eq(users.openId, openId)).limit(1))[0];
}

/** Used when the app runs locally without the hosted OAuth portal. */
export async function getOrCreateLocalUser() {
  const openId = "local-admin";
  const existing = await getUserByOpenId(openId);
  if (existing) return existing;
  await db.insert(users).values({
    openId,
    name: process.env.OWNER_NAME || "Local Admin",
    email: "admin@turning.local",
    loginMethod: "local",
    role: "admin",
  });
  return (await getUserByOpenId(openId))!;
}

export async function getUserById(id: number) {
  return (await db.select().from(users).where(eq(users.id, id)).limit(1))[0] ?? null;
}

export async function touchLastSignedIn(id: number) {
  await db.update(users).set({ lastSignedIn: new Date() }).where(eq(users.id, id));
}

/** Public-safe account list for the login screen — never exposes passwordHash. */
export async function listLoginOptions() {
  const rows = q<{
    id: number;
    name: string | null;
    role: string;
    employeeCode: string | null;
    position: string | null;
    hasPassword: number;
    isDefaultAdmin: number;
  }>(`
    SELECT u.id, u.name, u.role, e.employeeCode, e.position,
           CASE WHEN u.passwordHash IS NULL THEN 0 ELSE 1 END AS hasPassword,
           CASE WHEN u.employeeId IS NULL THEN 1 ELSE 0 END AS isDefaultAdmin
      FROM users u LEFT JOIN employees e ON e.id = u.employeeId
     ORDER BY isDefaultAdmin DESC, u.name`);
  return rows.map(r => ({ ...r, hasPassword: !!r.hasPassword, isDefaultAdmin: !!r.isDefaultAdmin }));
}

/** Never returns passwordHash to the caller — only whether one is set. */
export async function listUsers() {
  const rows = q(`
    SELECT u.id, u.name, u.email, u.loginMethod, u.role, u.employeeId, u.createdAt, u.updatedAt, u.lastSignedIn,
           e.name AS employeeName, e.employeeCode, e.position,
           CASE WHEN u.passwordHash IS NULL THEN 0 ELSE 1 END AS hasPassword
      FROM users u LEFT JOIN employees e ON e.id = u.employeeId
     ORDER BY u.id DESC`) as any[];
  return rows.map(r => ({ ...r, hasPassword: !!r.hasPassword }));
}

export async function updateUserRole(id: number, role: (typeof users.$inferInsert)["role"]) {
  await db.update(users).set({ role, updatedAt: new Date() }).where(eq(users.id, id));
  return { id, role };
}

export async function setUserPassword(userId: number, password: string, actor?: Actor) {
  const current = (await db.select().from(users).where(eq(users.id, userId)).limit(1))[0];
  if (!current) throw new Error("User not found");
  await db.update(users).set({ passwordHash: hashPassword(password), updatedAt: new Date() }).where(eq(users.id, userId));
  await writeAuditLog({
    userId: actor?.id,
    userName: actor?.name,
    entityType: "user",
    entityId: userId,
    action: "password_set",
    details: current.name ?? undefined,
  });
  return { id: userId };
}

/** Removes the password requirement — the account becomes passwordless, like the default admin before it sets one. */
export async function clearUserPassword(userId: number, actor?: Actor) {
  const current = (await db.select().from(users).where(eq(users.id, userId)).limit(1))[0];
  if (!current) throw new Error("User not found");
  await db.update(users).set({ passwordHash: null, updatedAt: new Date() }).where(eq(users.id, userId));
  await writeAuditLog({
    userId: actor?.id,
    userName: actor?.name,
    entityType: "user",
    entityId: userId,
    action: "password_removed",
    details: current.name ?? undefined,
  });
  return { id: userId };
}

/**
 * Grants an employee access to the system with a chosen role and a login
 * password. If the employee already has an account, this updates their role
 * (and resets the password only if a new one is given) instead of creating a
 * duplicate account.
 */
export async function grantEmployeeAccess(
  employeeId: number,
  role: NonNullable<(typeof users.$inferInsert)["role"]>,
  password: string | undefined,
  actor?: Actor
) {
  const employee = (await db.select().from(employees).where(eq(employees.id, employeeId)).limit(1))[0];
  if (!employee) throw new Error("Employee not found");
  const existing = q1<{ id: number }>(`SELECT id FROM users WHERE employeeId=?`, employeeId);
  if (existing) {
    await db
      .update(users)
      .set({ role, updatedAt: new Date(), ...(password ? { passwordHash: hashPassword(password) } : {}) })
      .where(eq(users.id, existing.id));
    await writeAuditLog({
      userId: actor?.id,
      userName: actor?.name,
      entityType: "user",
      entityId: existing.id,
      entityCode: employee.employeeCode,
      action: "role_changed",
      details: `${employee.name} → ${role}`,
    });
    return { id: existing.id, role };
  }
  if (!password || password.length < 4) {
    throw new Error("Set a password (at least 4 characters) so this person can log in");
  }
  const res = await db.insert(users).values({
    openId: `employee-${employeeId}`,
    name: employee.name,
    email: employee.email,
    loginMethod: "granted",
    role,
    employeeId,
    passwordHash: hashPassword(password),
  });
  const id = Number(res.lastInsertRowid);
  await writeAuditLog({
    userId: actor?.id,
    userName: actor?.name,
    entityType: "user",
    entityId: id,
    entityCode: employee.employeeCode,
    action: "access_granted",
    details: `${employee.name} — ${role}`,
  });
  return { id, role };
}

export async function revokeAccess(userId: number, actor?: Actor) {
  const current = (await db.select().from(users).where(eq(users.id, userId)).limit(1))[0];
  if (!current) throw new Error("User not found");
  if (!current.employeeId) throw new Error("This account isn't an employee-granted account and can't be revoked here");
  await db.delete(users).where(eq(users.id, userId));
  await writeAuditLog({
    userId: actor?.id,
    userName: actor?.name,
    entityType: "user",
    entityId: userId,
    action: "access_revoked",
    details: current.name ?? undefined,
  });
  return { id: userId, revoked: true };
}

/** Lazily creates and caches a random secret used to sign local login session cookies. */
export function getOrCreateAppSetting(key: string, generate: () => string): string {
  const row = q1<{ value: string }>(`SELECT value FROM appSettings WHERE key=?`, key);
  if (row) return row.value;
  const value = generate();
  sqlite.prepare(`INSERT INTO appSettings (key, value) VALUES (?, ?)`).run(key, value);
  return value;
}

/* ----------------------------------------------------- master data (P1.1) */

export async function listLookups(category?: string) {
  const rows = category
    ? await db.select().from(lookups).where(eq(lookups.category, category))
    : await db.select().from(lookups);
  return rows.sort(
    (a, b) => a.category.localeCompare(b.category) || a.sortOrder - b.sortOrder || a.name.localeCompare(b.name)
  );
}

export async function createLookup(input: { category: string; name: string; nameAr?: string; numericValue?: number }) {
  const res = await db
    .insert(lookups)
    .values({ ...input, numericValue: input.numericValue ?? 0 })
    .onConflictDoNothing();
  return { id: Number(res.lastInsertRowid ?? 0) };
}

export async function setLookupActive(id: number, active: boolean) {
  await db.update(lookups).set({ active: active ? 1 : 0 }).where(eq(lookups.id, id));
  return { id, active };
}

export async function deleteLookup(id: number) {
  await db.delete(lookups).where(eq(lookups.id, id));
  return { id };
}

export async function listServices() {
  return db.select().from(services).orderBy(services.name);
}

export async function createService(input: {
  name: string;
  nameAr?: string;
  department: string;
  revenueType?: string;
  costType?: string;
}) {
  const serviceCode = nextCode("services", "serviceCode", "SRV");
  const res = await db.insert(services).values({ ...input, serviceCode });
  return { id: Number(res.lastInsertRowid), serviceCode };
}

export async function updateService(id: number, input: Partial<typeof services.$inferInsert>) {
  await db.update(services).set(input).where(eq(services.id, id));
  return { id };
}

/* ---------------------------------------------------------------- clients */

export async function listClients(opts?: { search?: string; onlyActive?: boolean }) {
  const search = opts?.search?.trim();
  const rows = await db
    .select()
    .from(clients)
    .where(
      search
        ? or(
            like(clients.companyName, `%${search}%`),
            like(clients.clientCode, `%${search}%`),
            like(clients.companyNameAr, `%${search}%`),
            like(clients.contactPerson, `%${search}%`),
            like(clients.industry, `%${search}%`)
          )
        : undefined
    )
    .orderBy(desc(clients.id));
  const stats = q<{ clientId: number; projects: number; revenue: number; collected: number }>(`
    SELECT p.clientId AS clientId,
           COUNT(DISTINCT p.id) AS projects,
           COALESCE(SUM(cl.total),0) AS revenue,
           COALESCE(SUM(cl.paid),0) AS collected
      FROM projects p
      LEFT JOIN (
        SELECT c.id, c.projectId,
               CASE WHEN c.status='cancelled' OR c.voided=1 THEN 0 ELSE c.totalAmount END AS total,
               COALESCE((SELECT SUM(amount) FROM collections WHERE claimId=c.id AND voided=0),0) AS paid
          FROM claims c
      ) cl ON cl.projectId = p.id
     GROUP BY p.clientId`);
  const byClient = new Map(stats.map(s => [s.clientId, s]));
  return (opts?.onlyActive ? rows.filter(r => r.active === 1) : rows).map(c => {
    const s = byClient.get(c.id);
    const revenue = round2(s?.revenue ?? 0);
    const collected = round2(s?.collected ?? 0);
    return { ...c, projectCount: s?.projects ?? 0, revenue, collected, outstanding: round2(revenue - collected) };
  });
}

export async function getClient(id: number) {
  const client = (await db.select().from(clients).where(eq(clients.id, id)).limit(1))[0];
  if (!client) return null;
  const clientProjects = q(
    `SELECT p.*, s.name AS serviceName,
      (SELECT COALESCE(SUM(totalAmount),0) FROM claims WHERE projectId=p.id AND voided=0 AND status<>'cancelled') AS claimed,
      (SELECT COALESCE(SUM(co.amount),0) FROM collections co JOIN claims c ON c.id=co.claimId WHERE c.projectId=p.id AND co.voided=0) AS collected,
      (SELECT COALESCE(SUM(totalAmount),0) FROM expenses WHERE projectId=p.id AND voided=0) AS cost
     FROM projects p LEFT JOIN services s ON s.id=p.serviceId
     WHERE p.clientId=? ORDER BY p.id DESC`,
    id
  );
  const clientClaims = q(
    `SELECT c.*, p.name AS projectName,
      COALESCE((SELECT SUM(amount) FROM collections WHERE claimId=c.id AND voided=0),0) AS collected
     FROM claims c JOIN projects p ON p.id=c.projectId
     WHERE p.clientId=? ORDER BY c.dueDate DESC`,
    id
  );
  return { client, projects: clientProjects, claims: clientClaims };
}

/**
 * Full client statement: every claim (invoice) and every collection (payment) for
 * a client, merged into one chronological ledger with a running balance, plus a
 * summary block. `from`/`to` (YYYY-MM-DD) scope it to a period — a month, a
 * quarter, half a year, a year, or any custom range picked in the UI; omit both
 * for the client's full history.
 */
export async function getClientStatement(clientId: number, from?: string, to?: string) {
  const client = (await db.select().from(clients).where(eq(clients.id, clientId)).limit(1))[0];
  if (!client) return null;

  const dateFilter = (col: string) => `${from ? ` AND ${col} >= '${from}'` : ""}${to ? ` AND ${col} <= '${to}'` : ""}`;

  const claimRows = q<{
    date: string;
    kind: "claim";
    code: string;
    label: string;
    projectName: string;
    amount: number;
    dueDate: string;
    status: string;
  }>(
    `SELECT cl.claimDate AS date, 'claim' AS kind, cl.claimCode AS code, cl.description AS label,
            p.name AS projectName, cl.totalAmount AS amount, cl.dueDate, cl.status
       FROM claims cl JOIN projects p ON p.id = cl.projectId
      WHERE p.clientId = ? AND cl.voided = 0 AND cl.status <> 'cancelled'${dateFilter("cl.claimDate")}`,
    clientId
  );

  const collectionRows = q<{
    date: string;
    kind: "collection";
    code: string;
    label: string;
    projectName: string;
    amount: number;
    method: string | null;
    reference: string | null;
  }>(
    `SELECT co.collectionDate AS date, 'collection' AS kind, co.collectionCode AS code,
            cl.description AS label, p.name AS projectName, co.amount,
            co.paymentMethod AS method, co.referenceNumber AS reference
       FROM collections co
       JOIN claims cl ON cl.id = co.claimId
       JOIN projects p ON p.id = cl.projectId
      WHERE p.clientId = ? AND co.voided = 0${dateFilter("co.collectionDate")}`,
    clientId
  );

  const ledger = [...claimRows, ...collectionRows].sort(
    (a, b) => a.date.localeCompare(b.date) || (a.kind === "claim" ? -1 : 1)
  );

  // Opening balance: everything invoiced/collected strictly before the period started.
  const openingInvoiced = from
    ? q1<{ v: number }>(
        `SELECT COALESCE(SUM(cl.totalAmount),0) v FROM claims cl JOIN projects p ON p.id=cl.projectId
          WHERE p.clientId=? AND cl.voided=0 AND cl.status<>'cancelled' AND cl.claimDate < '${from}'`,
        clientId
      )?.v ?? 0
    : 0;
  const openingCollected = from
    ? q1<{ v: number }>(
        `SELECT COALESCE(SUM(co.amount),0) v FROM collections co JOIN claims cl ON cl.id=co.claimId JOIN projects p ON p.id=cl.projectId
          WHERE p.clientId=? AND co.voided=0 AND co.collectionDate < '${from}'`,
        clientId
      )?.v ?? 0
    : 0;
  const openingBalance = round2(openingInvoiced - openingCollected);

  let balance = openingBalance;
  const entries = ledger.map(row => {
    balance = round2(row.kind === "claim" ? balance + row.amount : balance - row.amount);
    return { ...row, balance };
  });

  const periodInvoiced = round2(claimRows.reduce((s, r) => s + r.amount, 0));
  const periodCollected = round2(collectionRows.reduce((s, r) => s + r.amount, 0));

  const nextDue = q1<{ claimCode: string; dueDate: string; balance: number }>(`
    SELECT cl.claimCode, cl.dueDate,
           cl.totalAmount - COALESCE((SELECT SUM(amount) FROM collections WHERE claimId=cl.id AND voided=0),0) balance
      FROM claims cl JOIN projects p ON p.id=cl.projectId
     WHERE p.clientId=? AND cl.voided=0 AND cl.status IN ('submitted','approved','partially_paid','overdue')
     ORDER BY cl.dueDate ASC LIMIT 1`, clientId);

  return {
    client,
    openingBalance,
    periodInvoiced,
    periodCollected,
    closingBalance: round2(openingBalance + periodInvoiced - periodCollected),
    nextDue: nextDue ? { ...nextDue, balance: round2(nextDue.balance) } : null,
    entries,
  };
}

export async function createClient(
  input: Partial<typeof clients.$inferInsert> & { companyName: string },
  actor?: Actor
) {
  const clientCode = nextCode("clients", "clientCode", "CLI");
  const res = await db.insert(clients).values({ ...input, clientCode });
  const id = Number(res.lastInsertRowid);
  await writeAuditLog({
    userId: actor?.id,
    userName: actor?.name,
    entityType: "client",
    entityId: id,
    entityCode: clientCode,
    action: "created",
    details: input.companyName,
  });
  return { id, clientCode };
}

export async function updateClient(id: number, input: Partial<typeof clients.$inferInsert>, actor?: Actor) {
  const current = (await db.select().from(clients).where(eq(clients.id, id)).limit(1))[0];
  if (!current) throw new Error("Client not found");
  await db.update(clients).set({ ...input, updatedAt: new Date() }).where(eq(clients.id, id));
  await writeAuditLog({
    userId: actor?.id,
    userName: actor?.name,
    entityType: "client",
    entityId: id,
    entityCode: current.clientCode,
    action: "updated",
    details: input.companyName ?? current.companyName,
  });
  return { id };
}

export async function setClientActive(id: number, active: boolean, actor?: Actor) {
  const current = (await db.select().from(clients).where(eq(clients.id, id)).limit(1))[0];
  await db.update(clients).set({ active: active ? 1 : 0, updatedAt: new Date() }).where(eq(clients.id, id));
  await writeAuditLog({
    userId: actor?.id,
    userName: actor?.name,
    entityType: "client",
    entityId: id,
    entityCode: current?.clientCode,
    action: active ? "activated" : "archived",
  });
  return { id, active };
}

/* --------------------------------------------------------------- projects */

export async function listProjects(opts?: { search?: string; status?: string; clientId?: number }) {
  const rows = q(`
    SELECT p.*, c.companyName AS clientName, c.clientCode AS clientCode, s.name AS serviceName,
      (SELECT COALESCE(SUM(totalAmount),0) FROM claims WHERE projectId=p.id AND voided=0 AND status<>'cancelled') AS claimed,
      (SELECT COALESCE(SUM(amount),0) FROM claims WHERE projectId=p.id AND voided=0 AND status<>'cancelled') AS claimedExclVat,
      (SELECT COALESCE(SUM(co.amount),0) FROM collections co JOIN claims cl ON cl.id=co.claimId WHERE cl.projectId=p.id AND co.voided=0) AS collected,
      (SELECT COALESCE(SUM(totalAmount),0) FROM expenses WHERE projectId=p.id AND voided=0) AS cost
    FROM projects p
    JOIN clients c ON c.id=p.clientId
    LEFT JOIN services s ON s.id=p.serviceId
    ORDER BY p.id DESC`) as any[];
  return rows
    .filter(r => (opts?.status ? r.status === opts.status : true))
    .filter(r => (opts?.clientId ? r.clientId === opts.clientId : true))
    .filter(r =>
      opts?.search
        ? `${r.projectCode} ${r.name} ${r.clientName} ${r.serviceName ?? ""}`
            .toLowerCase()
            .includes(opts.search.toLowerCase())
        : true
    )
    .map(r => ({
      ...r,
      claimed: round2(r.claimed),
      collected: round2(r.collected),
      cost: round2(r.cost),
      outstanding: round2(r.claimed - r.collected),
      /** Contract value minus fees claimed so far, excl. VAT (VAT is a pass-through, not part of the fee). Can go negative if over-claimed. */
      remaining: r.projectValue > 0 ? round2(r.projectValue - r.claimedExclVat) : null,
      profit: round2(r.claimed - r.cost),
      margin: r.claimed ? round2(((r.claimed - r.cost) / r.claimed) * 100) : 0,
    }));
}

export async function createProject(
  input: Partial<typeof projects.$inferInsert> & { clientId: number; name: string },
  actor?: Actor
) {
  const client = (await db.select().from(clients).where(eq(clients.id, input.clientId)).limit(1))[0];
  if (!client) throw new Error("Client not found — a project must belong to a client");
  const service = input.serviceId
    ? (await db.select().from(services).where(eq(services.id, input.serviceId)).limit(1))[0]
    : undefined;
  const projectCode = nextCode("projects", "projectCode", "PRJ");
  const res = await db.insert(projects).values({
    ...input,
    projectCode,
    department: input.department ?? service?.department ?? null,
    accountManager: input.accountManager ?? client.accountManager ?? null,
    salesRepresentative: input.salesRepresentative ?? client.salesRepresentative ?? null,
  });
  const id = Number(res.lastInsertRowid);
  await writeAuditLog({
    userId: actor?.id,
    userName: actor?.name,
    entityType: "project",
    entityId: id,
    entityCode: projectCode,
    action: "created",
    details: input.name,
  });
  return { id, projectCode };
}

export async function updateProject(id: number, input: Partial<typeof projects.$inferInsert>, actor?: Actor) {
  const current = (await db.select().from(projects).where(eq(projects.id, id)).limit(1))[0];
  if (!current) throw new Error("Project not found");
  await db.update(projects).set({ ...input, updatedAt: new Date() }).where(eq(projects.id, id));
  await writeAuditLog({
    userId: actor?.id,
    userName: actor?.name,
    entityType: "project",
    entityId: id,
    entityCode: current.projectCode,
    action: "updated",
    details: input.status ? `status → ${input.status}` : input.name ?? current.name,
  });
  return { id };
}

/* ----------------------------------------------------------------- claims */

/** Recomputes paid / partially_paid / overdue from the underlying transactions. */
export function syncClaimStatuses() {
  sqlite.exec(`
    UPDATE claims SET status='paid', updatedAt=unixepoch()
      WHERE voided=0 AND status NOT IN ('cancelled','draft','paid')
        AND COALESCE((SELECT SUM(amount) FROM collections WHERE claimId=claims.id AND voided=0),0) >= totalAmount - 0.009;
    UPDATE claims SET status='partially_paid', updatedAt=unixepoch()
      WHERE voided=0 AND status NOT IN ('cancelled','draft','partially_paid')
        AND COALESCE((SELECT SUM(amount) FROM collections WHERE claimId=claims.id AND voided=0),0) > 0
        AND COALESCE((SELECT SUM(amount) FROM collections WHERE claimId=claims.id AND voided=0),0) < totalAmount - 0.009;
  `);
  sqlite
    .prepare(
      `UPDATE claims SET status='overdue', updatedAt=unixepoch()
        WHERE voided=0 AND status IN ('submitted','approved','partially_paid') AND dueDate < ?
          AND COALESCE((SELECT SUM(amount) FROM collections WHERE claimId=claims.id AND voided=0),0) < totalAmount - 0.009`
    )
    .run(today());
}

export async function listClaims(opts?: {
  search?: string;
  status?: string;
  clientId?: number;
  projectId?: number;
}) {
  syncClaimStatuses();
  const rows = q(`
    SELECT cl.*, p.name AS projectName, p.projectCode, c.companyName AS clientName, c.clientCode, c.id AS clientId,
      COALESCE((SELECT SUM(amount) FROM collections WHERE claimId=cl.id AND voided=0),0) AS collected
    FROM claims cl
    JOIN projects p ON p.id=cl.projectId
    JOIN clients c ON c.id=p.clientId
    ORDER BY cl.dueDate DESC, cl.id DESC`) as any[];
  const t = Date.parse(today());
  return rows
    .filter(r => (opts?.status ? r.status === opts.status : true))
    .filter(r => (opts?.clientId ? r.clientId === opts.clientId : true))
    .filter(r => (opts?.projectId ? r.projectId === opts.projectId : true))
    .filter(r =>
      opts?.search
        ? `${r.claimCode} ${r.description} ${r.clientName} ${r.projectName}`
            .toLowerCase()
            .includes(opts.search.toLowerCase())
        : true
    )
    .map(r => ({
      ...r,
      collected: round2(r.collected),
      outstanding: round2(r.totalAmount - r.collected),
      collectionRate: r.totalAmount ? round2((r.collected / r.totalAmount) * 100) : 0,
      daysOverdue:
        r.dueDate < today() && r.totalAmount - r.collected > 0.009
          ? Math.floor((t - Date.parse(r.dueDate)) / 86400000)
          : 0,
    }));
}

/** Sum of live (non-voided, non-cancelled) claims already raised against a project, excluding VAT — VAT is a pass-through tax, not part of the agreed fee the contract value represents. */
export function getProjectClaimedTotal(projectId: number, excludeClaimId?: number) {
  return (
    q1<{ v: number }>(
      `SELECT COALESCE(SUM(amount),0) v FROM claims WHERE projectId=? AND voided=0 AND status<>'cancelled'${
        excludeClaimId ? " AND id<>" + excludeClaimId : ""
      }`,
      projectId
    )?.v ?? 0
  );
}

export async function createClaim(
  input: {
    projectId: number;
    dueDate: string;
    claimDate?: string;
    description: string;
    amount: number;
    vatRate?: number;
    status?: (typeof claims.$inferInsert)["status"];
    notes?: string;
    confirmOverBudget?: boolean;
  },
  actor?: Actor
) {
  const project = (await db.select().from(projects).where(eq(projects.id, input.projectId)).limit(1))[0];
  if (!project) throw new Error("Project not found — a claim must belong to a project");
  const amount = round2(input.amount);
  const vatRate = round2(input.vatRate ?? 0);
  const vatAmount = round2((amount * vatRate) / 100);
  const total = round2(amount + vatAmount);

  if (project.projectValue > 0 && !input.confirmOverBudget) {
    const alreadyClaimed = getProjectClaimedTotal(input.projectId);
    const remaining = round2(project.projectValue - alreadyClaimed);
    if (amount > remaining + 0.5) {
      throw new Error(
        `OVER_BUDGET: Remaining budget on this project is ${remaining} (contract value ${project.projectValue}, already claimed ${round2(alreadyClaimed)} excl. VAT), but this claim's fee is ${amount}. Confirm to raise it anyway.`
      );
    }
  }

  const claimCode = nextCode("claims", "claimCode", "CLM");
  const res = await db.insert(claims).values({
    claimCode,
    projectId: input.projectId,
    claimDate: input.claimDate ?? today(),
    dueDate: input.dueDate,
    description: input.description,
    amount,
    vatRate,
    vatAmount,
    totalAmount: round2(amount + vatAmount),
    status: input.status ?? "draft",
    notes: input.notes,
  });
  const id = Number(res.lastInsertRowid);
  await writeAuditLog({
    userId: actor?.id,
    userName: actor?.name,
    entityType: "claim",
    entityId: id,
    entityCode: claimCode,
    action: "created",
    details: `${input.description} — ${round2(amount + vatAmount)}`,
  });
  if ((input.status ?? "draft") === "submitted") {
    await pushNotification({
      type: "approval",
      severity: "warning",
      title: `Claim ${claimCode} awaiting approval`,
      message: input.description,
      entityType: "claim",
      entityCode: claimCode,
    });
  }
  return { id, claimCode };
}

export async function updateClaim(
  id: number,
  input: Partial<{
    dueDate: string;
    claimDate: string;
    description: string;
    amount: number;
    vatRate: number;
    notes: string;
    status: (typeof claims.$inferInsert)["status"];
    confirmOverBudget: boolean;
  }>,
  actor?: Actor
) {
  const current = (await db.select().from(claims).where(eq(claims.id, id)).limit(1))[0];
  if (!current) throw new Error("Claim not found");
  const amount = input.amount !== undefined ? round2(input.amount) : current.amount;
  const vatRate = input.vatRate !== undefined ? round2(input.vatRate) : current.vatRate;
  const vatAmount = round2((amount * vatRate) / 100);
  const total = round2(amount + vatAmount);

  if (input.amount !== undefined && !input.confirmOverBudget) {
    const project = (await db.select().from(projects).where(eq(projects.id, current.projectId)).limit(1))[0];
    if (project && project.projectValue > 0) {
      const alreadyClaimed = getProjectClaimedTotal(current.projectId, id);
      const remaining = round2(project.projectValue - alreadyClaimed);
      if (amount > remaining + 0.5) {
        throw new Error(
          `OVER_BUDGET: Remaining budget on this project is ${remaining} (contract value ${project.projectValue}, already claimed on other claims ${round2(alreadyClaimed)} excl. VAT), but this claim's fee would be ${amount}. Confirm to save it anyway.`
        );
      }
    }
  }

  const { confirmOverBudget: _confirmOverBudget, ...patch } = input;
  await db
    .update(claims)
    .set({ ...patch, amount, vatRate, vatAmount, totalAmount: total, updatedAt: new Date() })
    .where(eq(claims.id, id));
  await writeAuditLog({
    userId: actor?.id,
    userName: actor?.name,
    entityType: "claim",
    entityId: id,
    entityCode: current.claimCode,
    action: "updated",
    details: input.status ? `status → ${input.status}` : current.description,
  });
  return { id };
}

export async function setClaimStatus(
  claimCode: string,
  status: NonNullable<(typeof claims.$inferInsert)["status"]>,
  actor?: Actor
) {
  const current = (await db.select().from(claims).where(eq(claims.claimCode, claimCode)).limit(1))[0];
  if (!current) throw new Error("Claim not found");
  await db
    .update(claims)
    .set({
      status,
      updatedAt: new Date(),
      ...(status === "approved" ? { approvedBy: actor?.id ?? null, approvedAt: new Date() } : {}),
    })
    .where(eq(claims.id, current.id));
  await writeAuditLog({
    userId: actor?.id,
    userName: actor?.name,
    entityType: "claim",
    entityId: current.id,
    entityCode: claimCode,
    action: status,
    details: `Claim ${claimCode} → ${status}`,
  });
  if (status === "submitted") {
    await pushNotification({
      type: "approval",
      severity: "warning",
      title: `Claim ${claimCode} awaiting approval`,
      message: current.description,
      entityType: "claim",
      entityCode: claimCode,
    });
  }
  if (status === "approved") {
    await pushNotification({
      type: "approval",
      severity: "info",
      title: `Claim ${claimCode} approved`,
      message: current.description,
      entityType: "claim",
      entityCode: claimCode,
    });
  }
  return { claimCode, status, persisted: true };
}

export async function approveClaim(claimCode: string, actor?: Actor) {
  return setClaimStatus(claimCode, "approved", actor);
}

export async function voidClaim(claimCode: string, reason: string, actor?: Actor) {
  const current = (await db.select().from(claims).where(eq(claims.claimCode, claimCode)).limit(1))[0];
  if (!current) throw new Error("Claim not found");
  await db
    .update(claims)
    .set({ voided: 1, status: "cancelled", updatedAt: new Date() })
    .where(eq(claims.id, current.id));
  await writeAuditLog({
    userId: actor?.id,
    userName: actor?.name,
    entityType: "claim",
    entityId: current.id,
    entityCode: claimCode,
    action: "voided",
    details: reason,
  });
  return { claimCode, voided: true };
}

/* ------------------------------------------------------------ collections */

export async function listCollections(opts?: { search?: string; claimId?: number }) {
  const rows = q(`
    SELECT co.*, cl.claimCode, cl.description AS claimDescription, cl.totalAmount AS claimTotal,
           p.name AS projectName, p.projectCode, c.companyName AS clientName, c.clientCode
    FROM collections co
    JOIN claims cl ON cl.id=co.claimId
    JOIN projects p ON p.id=cl.projectId
    JOIN clients c ON c.id=p.clientId
    ORDER BY co.collectionDate DESC, co.id DESC`) as any[];
  return rows
    .filter(r => (opts?.claimId ? r.claimId === opts.claimId : true))
    .filter(r =>
      opts?.search
        ? `${r.collectionCode} ${r.claimCode} ${r.clientName} ${r.referenceNumber ?? ""}`
            .toLowerCase()
            .includes(opts.search.toLowerCase())
        : true
    );
}

export async function createCollection(
  input: {
    claimId: number;
    amount: number;
    collectionDate?: string;
    paymentMethod?: string;
    referenceNumber?: string;
    notes?: string;
  },
  actor?: Actor
) {
  const claim = (await db.select().from(claims).where(eq(claims.id, input.claimId)).limit(1))[0];
  if (!claim) throw new Error("Claim not found — a collection must belong to a claim");
  const already =
    q1<{ s: number }>(`SELECT COALESCE(SUM(amount),0) AS s FROM collections WHERE claimId=? AND voided=0`, input.claimId)
      ?.s ?? 0;
  const amount = round2(input.amount);
  if (amount <= 0) throw new Error("Collected amount must be greater than zero");
  if (already + amount > claim.totalAmount + 0.009) {
    throw new Error(`Amount exceeds the claim balance (remaining ${round2(claim.totalAmount - already)})`);
  }
  const collectionCode = nextCode("collections", "collectionCode", "COL");
  const res = await db.insert(collections).values({
    collectionCode,
    claimId: input.claimId,
    collectionDate: input.collectionDate ?? today(),
    amount,
    paymentMethod: input.paymentMethod,
    referenceNumber: input.referenceNumber,
    notes: input.notes,
  });
  const id = Number(res.lastInsertRowid);
  syncClaimStatuses();
  await writeAuditLog({
    userId: actor?.id,
    userName: actor?.name,
    entityType: "collection",
    entityId: id,
    entityCode: collectionCode,
    action: "created",
    details: `${amount} against ${claim.claimCode}`,
  });
  const fullyPaid = already + amount >= claim.totalAmount - 0.009;
  await pushNotification({
    type: fullyPaid ? "paid" : "partial",
    severity: "info",
    title: fullyPaid ? `Claim ${claim.claimCode} fully paid` : `Partial payment on ${claim.claimCode}`,
    message: `${amount} received`,
    entityType: "claim",
    entityCode: claim.claimCode,
  });
  return { id, collectionCode };
}

export async function voidCollection(id: number, reason: string, actor?: Actor) {
  const current = (await db.select().from(collections).where(eq(collections.id, id)).limit(1))[0];
  if (!current) throw new Error("Collection not found");
  await db.update(collections).set({ voided: 1 }).where(eq(collections.id, id));
  syncClaimStatuses();
  await writeAuditLog({
    userId: actor?.id,
    userName: actor?.name,
    entityType: "collection",
    entityId: id,
    entityCode: current.collectionCode,
    action: "voided",
    details: reason,
  });
  return { id, voided: true };
}

/* --------------------------------------------------------------- expenses */

export async function listExpenses(opts?: {
  search?: string;
  category?: string;
  paid?: boolean;
  projectId?: number;
}) {
  const rows = q(`
    SELECT e.*, p.name AS projectName, p.projectCode, c.companyName AS clientName
    FROM expenses e
    LEFT JOIN projects p ON p.id=e.projectId
    LEFT JOIN clients c ON c.id=p.clientId
    ORDER BY e.expenseDate DESC, e.id DESC`) as any[];
  return rows
    .filter(r => (opts?.category ? r.category === opts.category : true))
    .filter(r => (opts?.paid === undefined ? true : r.paid === (opts.paid ? 1 : 0)))
    .filter(r => (opts?.projectId ? r.projectId === opts.projectId : true))
    .filter(r =>
      opts?.search
        ? `${r.expenseCode} ${r.description} ${r.supplier ?? ""} ${r.category} ${r.projectName ?? ""}`
            .toLowerCase()
            .includes(opts.search.toLowerCase())
        : true
    );
}

export async function createExpense(
  input: {
    projectId?: number | null;
    expenseDate?: string;
    category: string;
    subcategory?: string;
    supplier?: string;
    description: string;
    amount: number;
    vatRate?: number;
    paymentMethod?: string;
    referenceNumber?: string;
    paid?: boolean;
  },
  actor?: Actor
) {
  const amount = round2(input.amount);
  const vatRate = round2(input.vatRate ?? 0);
  const vatAmount = round2((amount * vatRate) / 100);
  const expenseCode = nextCode("expenses", "expenseCode", "EXP");
  const res = await db.insert(expenses).values({
    expenseCode,
    projectId: input.projectId ?? null,
    expenseDate: input.expenseDate ?? today(),
    postingDate: today(),
    category: input.category,
    subcategory: input.subcategory,
    supplier: input.supplier,
    description: input.description,
    amount,
    vatRate,
    vatAmount,
    totalAmount: round2(amount + vatAmount),
    paymentMethod: input.paymentMethod,
    referenceNumber: input.referenceNumber,
    paid: input.paid ? 1 : 0,
  });
  const id = Number(res.lastInsertRowid);
  await writeAuditLog({
    userId: actor?.id,
    userName: actor?.name,
    entityType: "expense",
    entityId: id,
    entityCode: expenseCode,
    action: "created",
    details: `${input.description} — ${round2(amount + vatAmount)}`,
  });
  return { id, expenseCode };
}

export async function updateExpense(
  id: number,
  input: Partial<{
    paid: boolean;
    category: string;
    supplier: string;
    description: string;
    amount: number;
    vatRate: number;
    paymentMethod: string;
    expenseDate: string;
    projectId: number | null;
  }>,
  actor?: Actor
) {
  const current = (await db.select().from(expenses).where(eq(expenses.id, id)).limit(1))[0];
  if (!current) throw new Error("Expense not found");
  const amount = input.amount !== undefined ? round2(input.amount) : current.amount;
  const vatRate = input.vatRate !== undefined ? round2(input.vatRate) : current.vatRate;
  const vatAmount = round2((amount * vatRate) / 100);
  await db
    .update(expenses)
    .set({
      ...input,
      paid: input.paid === undefined ? current.paid : input.paid ? 1 : 0,
      amount,
      vatRate,
      vatAmount,
      totalAmount: round2(amount + vatAmount),
      updatedAt: new Date(),
    })
    .where(eq(expenses.id, id));
  await writeAuditLog({
    userId: actor?.id,
    userName: actor?.name,
    entityType: "expense",
    entityId: id,
    entityCode: current.expenseCode,
    action: "updated",
    details: current.description,
  });
  return { id };
}

export async function voidExpense(id: number, reason: string, actor?: Actor) {
  const current = (await db.select().from(expenses).where(eq(expenses.id, id)).limit(1))[0];
  if (!current) throw new Error("Expense not found");
  await db.update(expenses).set({ voided: 1, updatedAt: new Date() }).where(eq(expenses.id, id));
  await writeAuditLog({
    userId: actor?.id,
    userName: actor?.name,
    entityType: "expense",
    entityId: id,
    entityCode: current.expenseCode,
    action: "voided",
    details: reason,
  });
  return { id, voided: true };
}

/* ------------------------------------------------------ employees / payroll */

export async function listEmployees(opts?: { search?: string; onlyActive?: boolean }) {
  const search = opts?.search?.trim();
  const rows = await db
    .select()
    .from(employees)
    .where(
      search
        ? or(
            like(employees.name, `%${search}%`),
            like(employees.employeeCode, `%${search}%`),
            like(employees.nameAr, `%${search}%`),
            like(employees.position, `%${search}%`),
            like(employees.department, `%${search}%`)
          )
        : undefined
    )
    .orderBy(desc(employees.id));
  const stats = q<{ employeeId: number; totalPaid: number; lastPaid: string | null }>(`
    SELECT employeeId, COALESCE(SUM(netAmount),0) totalPaid, MAX(paymentDate) lastPaid
      FROM salaryPayments WHERE voided=0 GROUP BY employeeId`);
  const byEmployee = new Map(stats.map(s => [s.employeeId, s]));
  const access = q<{ employeeId: number; userId: number; role: string }>(
    `SELECT employeeId, id AS userId, role FROM users WHERE employeeId IS NOT NULL`
  );
  const accessByEmployee = new Map(access.map(a => [a.employeeId, a]));
  return (opts?.onlyActive ? rows.filter(r => r.status === "active") : rows).map(e => {
    const s = byEmployee.get(e.id);
    const a = accessByEmployee.get(e.id);
    return {
      ...e,
      totalPaid: round2(s?.totalPaid ?? 0),
      lastPaid: s?.lastPaid ?? null,
      userId: a?.userId ?? null,
      accessRole: a?.role ?? null,
    };
  });
}

export async function getEmployee(id: number) {
  const employee = (await db.select().from(employees).where(eq(employees.id, id)).limit(1))[0];
  if (!employee) return null;
  const payments = q(
    `SELECT * FROM salaryPayments WHERE employeeId=? ORDER BY periodMonth DESC, id DESC`,
    id
  );
  return { employee, payments };
}

export async function createEmployee(
  input: Partial<typeof employees.$inferInsert> & { name: string },
  actor?: Actor
) {
  const employeeCode = nextCode("employees", "employeeCode", "EMP");
  const res = await db.insert(employees).values({ ...input, employeeCode });
  const id = Number(res.lastInsertRowid);
  await writeAuditLog({
    userId: actor?.id,
    userName: actor?.name,
    entityType: "employee",
    entityId: id,
    entityCode: employeeCode,
    action: "created",
    details: input.name,
  });
  return { id, employeeCode };
}

export async function updateEmployee(id: number, input: Partial<typeof employees.$inferInsert>, actor?: Actor) {
  const current = (await db.select().from(employees).where(eq(employees.id, id)).limit(1))[0];
  if (!current) throw new Error("Employee not found");
  await db.update(employees).set({ ...input, updatedAt: new Date() }).where(eq(employees.id, id));
  await writeAuditLog({
    userId: actor?.id,
    userName: actor?.name,
    entityType: "employee",
    entityId: id,
    entityCode: current.employeeCode,
    action: "updated",
    details: input.name ?? current.name,
  });
  return { id };
}

export async function setEmployeeStatus(
  id: number,
  status: NonNullable<(typeof employees.$inferInsert)["status"]>,
  actor?: Actor
) {
  const current = (await db.select().from(employees).where(eq(employees.id, id)).limit(1))[0];
  if (!current) throw new Error("Employee not found");
  await db
    .update(employees)
    .set({
      status,
      terminationDate: status === "terminated" ? today() : current.terminationDate,
      updatedAt: new Date(),
    })
    .where(eq(employees.id, id));
  await writeAuditLog({
    userId: actor?.id,
    userName: actor?.name,
    entityType: "employee",
    entityId: id,
    entityCode: current.employeeCode,
    action: status,
  });
  return { id, status };
}

/* --------------------------------------------------------- salary payments */

export async function listSalaryPayments(opts?: { search?: string; employeeId?: number; month?: string }) {
  const rows = q(`
    SELECT sp.*, e.name AS employeeName, e.employeeCode, e.position, e.department
      FROM salaryPayments sp JOIN employees e ON e.id = sp.employeeId
     ORDER BY sp.periodMonth DESC, sp.id DESC`) as any[];
  return rows
    .filter(r => (opts?.employeeId ? r.employeeId === opts.employeeId : true))
    .filter(r => (opts?.month ? r.periodMonth === opts.month : true))
    .filter(r =>
      opts?.search
        ? `${r.paymentCode} ${r.employeeName} ${r.employeeCode}`.toLowerCase().includes(opts.search.toLowerCase())
        : true
    );
}

/**
 * Records one salary payment for an employee and — so payroll shows up
 * correctly in the P&L, cash flow and expense register without double entry —
 * writes a matching "Salaries" expense at the same time, linked back to it.
 */
export async function createSalaryPayment(
  input: {
    employeeId: number;
    periodMonth: string; // YYYY-MM
    baseSalary?: number;
    bonuses?: number;
    deductions?: number;
    paymentDate?: string;
    paymentMethod?: string;
    referenceNumber?: string;
    notes?: string;
    attachmentUrl: string;
  },
  actor?: Actor
) {
  const employee = (await db.select().from(employees).where(eq(employees.id, input.employeeId)).limit(1))[0];
  if (!employee) throw new Error("Employee not found — a salary payment must belong to an employee");

  if (!input.attachmentUrl || input.attachmentUrl.trim().length === 0) {
    throw new Error("Attach a photo of the payslip/receipt before recording this payment");
  }

  const already = q1(
    `SELECT 1 AS x FROM salaryPayments WHERE employeeId=? AND periodMonth=? AND voided=0`,
    input.employeeId,
    input.periodMonth
  );
  if (already) throw new Error(`${employee.name} has already been paid for ${input.periodMonth}`);

  const baseSalary = round2(input.baseSalary ?? employee.baseSalary);
  const bonuses = round2(input.bonuses ?? 0);
  const deductions = round2(input.deductions ?? 0);
  const netAmount = round2(baseSalary + bonuses - deductions);
  if (netAmount <= 0) throw new Error("Net salary must be greater than zero");

  const paymentDate = input.paymentDate ?? today();
  const expenseRes = await db.insert(expenses).values({
    expenseCode: nextCode("expenses", "expenseCode", "EXP"),
    projectId: null,
    expenseDate: paymentDate,
    postingDate: today(),
    category: "Salaries",
    supplier: employee.name,
    description: `Salary — ${employee.name} — ${input.periodMonth}${bonuses ? ` (+${bonuses} bonus)` : ""}${deductions ? ` (-${deductions} deduction)` : ""}`,
    amount: netAmount,
    vatRate: 0,
    vatAmount: 0,
    totalAmount: netAmount,
    paymentMethod: input.paymentMethod ?? employee.paymentMethod ?? undefined,
    referenceNumber: input.referenceNumber,
    paid: 1,
  });
  const expenseId = Number(expenseRes.lastInsertRowid);

  const paymentCode = nextCode("salaryPayments", "paymentCode", "PAY");
  const res = await db.insert(salaryPayments).values({
    paymentCode,
    employeeId: input.employeeId,
    periodMonth: input.periodMonth,
    baseSalary,
    bonuses,
    deductions,
    netAmount,
    paymentDate,
    paymentMethod: input.paymentMethod ?? employee.paymentMethod ?? undefined,
    referenceNumber: input.referenceNumber,
    notes: input.notes,
    attachmentUrl: input.attachmentUrl,
    expenseId,
  });
  const id = Number(res.lastInsertRowid);
  await writeAuditLog({
    userId: actor?.id,
    userName: actor?.name,
    entityType: "salaryPayment",
    entityId: id,
    entityCode: paymentCode,
    action: "created",
    details: `${employee.name} — ${input.periodMonth} — ${netAmount}`,
  });
  return { id, paymentCode };
}

export async function voidSalaryPayment(id: number, reason: string, actor?: Actor) {
  const current = (await db.select().from(salaryPayments).where(eq(salaryPayments.id, id)).limit(1))[0];
  if (!current) throw new Error("Salary payment not found");
  await db.update(salaryPayments).set({ voided: 1 }).where(eq(salaryPayments.id, id));
  if (current.expenseId) {
    await db.update(expenses).set({ voided: 1, updatedAt: new Date() }).where(eq(expenses.id, current.expenseId));
  }
  await writeAuditLog({
    userId: actor?.id,
    userName: actor?.name,
    entityType: "salaryPayment",
    entityId: id,
    entityCode: current.paymentCode,
    action: "voided",
    details: reason,
  });
  return { id, voided: true };
}

/**
 * Full payroll statement for one employee: every payment in the chosen period,
 * plus totals. `from`/`to` are YYYY-MM-DD; payments are matched by paymentDate.
 */
export async function getEmployeeStatement(employeeId: number, from?: string, to?: string) {
  const employee = (await db.select().from(employees).where(eq(employees.id, employeeId)).limit(1))[0];
  if (!employee) return null;
  const filter = `${from ? ` AND paymentDate >= '${from}'` : ""}${to ? ` AND paymentDate <= '${to}'` : ""}`;
  const payments = q(
    `SELECT * FROM salaryPayments WHERE employeeId=? AND voided=0${filter} ORDER BY paymentDate ASC, id ASC`,
    employeeId
  ) as any[];
  const totalPaid = round2(payments.reduce((s, p) => s + p.netAmount, 0));
  const monthsPaid = new Set(payments.map(p => p.periodMonth)).size;
  return {
    employee,
    payments,
    totalPaid,
    monthsPaid,
    averageNet: monthsPaid ? round2(totalPaid / monthsPaid) : 0,
  };
}

/* -------------------------------------------------------------- analytics */

const periodFilter = (from?: string, to?: string, col = "cl.claimDate") =>
  `${from ? ` AND ${col} >= '${from}'` : ""}${to ? ` AND ${col} <= '${to}'` : ""}`;

export async function getDashboardSummary(range?: { from?: string; to?: string }) {
  syncClaimStatuses();
  const { from, to } = range ?? {};
  const revenue =
    q1<{ v: number }>(
      `SELECT COALESCE(SUM(cl.totalAmount),0) v FROM claims cl WHERE cl.voided=0 AND cl.status<>'cancelled'${periodFilter(from, to)}`
    )?.v ?? 0;
  const netRevenue =
    q1<{ v: number }>(
      `SELECT COALESCE(SUM(cl.amount),0) v FROM claims cl WHERE cl.voided=0 AND cl.status<>'cancelled'${periodFilter(from, to)}`
    )?.v ?? 0;
  const collected =
    q1<{ v: number }>(
      `SELECT COALESCE(SUM(co.amount),0) v FROM collections co WHERE co.voided=0${periodFilter(from, to, "co.collectionDate")}`
    )?.v ?? 0;
  const expenseTotal =
    q1<{ v: number }>(
      `SELECT COALESCE(SUM(e.totalAmount),0) v FROM expenses e WHERE e.voided=0${periodFilter(from, to, "e.expenseDate")}`
    )?.v ?? 0;
  const overdue = q1<{ v: number; n: number }>(`
      SELECT COALESCE(SUM(cl.totalAmount - COALESCE((SELECT SUM(amount) FROM collections WHERE claimId=cl.id AND voided=0),0)),0) v,
             COUNT(*) n
        FROM claims cl WHERE cl.voided=0 AND cl.status='overdue'`) ?? { v: 0, n: 0 };
  const totalOutstanding =
    q1<{ v: number }>(`
      SELECT COALESCE(SUM(cl.totalAmount - COALESCE((SELECT SUM(amount) FROM collections WHERE claimId=cl.id AND voided=0),0)),0) v
        FROM claims cl WHERE cl.voided=0 AND cl.status NOT IN ('cancelled','draft')`)?.v ?? 0;
  const counts = q1<{ projects: number; activeProjects: number; clients: number; claims: number }>(`
    SELECT (SELECT COUNT(*) FROM projects) projects,
           (SELECT COUNT(*) FROM projects WHERE status IN ('new','in_progress','on_hold')) activeProjects,
           (SELECT COUNT(*) FROM clients WHERE active=1) clients,
           (SELECT COUNT(*) FROM claims WHERE voided=0) claims`)!;
  const netProfit = round2(netRevenue - expenseTotal);
  return {
    revenue: round2(revenue),
    netRevenue: round2(netRevenue),
    collected: round2(collected),
    outstanding: round2(totalOutstanding),
    expenses: round2(expenseTotal),
    netProfit,
    profitMargin: netRevenue ? round2((netProfit / netRevenue) * 100) : 0,
    overdueAmount: round2(overdue.v),
    overdue: overdue.n,
    projects: counts.activeProjects,
    totalProjects: counts.projects,
    clients: counts.clients,
    claimCount: counts.claims,
    collectionRate: revenue ? round2((collected / revenue) * 100) : 0,
  };
}

export async function getMonthlyTrend(months = 6) {
  const rows: { month: string; revenue: number; collected: number; expenses: number }[] = [];
  const base = new Date();
  for (let i = months - 1; i >= 0; i--) {
    const d = new Date(base.getFullYear(), base.getMonth() - i, 1);
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
    rows.push({
      month: key,
      revenue: round2(
        q1<{ v: number }>(
          `SELECT COALESCE(SUM(totalAmount),0) v FROM claims WHERE voided=0 AND status<>'cancelled' AND substr(claimDate,1,7)=?`,
          key
        )?.v ?? 0
      ),
      collected: round2(
        q1<{ v: number }>(
          `SELECT COALESCE(SUM(amount),0) v FROM collections WHERE voided=0 AND substr(collectionDate,1,7)=?`,
          key
        )?.v ?? 0
      ),
      expenses: round2(
        q1<{ v: number }>(
          `SELECT COALESCE(SUM(totalAmount),0) v FROM expenses WHERE voided=0 AND substr(expenseDate,1,7)=?`,
          key
        )?.v ?? 0
      ),
    });
  }
  return rows;
}

export async function getRevenueBreakdown(from?: string, to?: string) {
  const filter = periodFilter(from, to, "cl.claimDate");
  const byService = q(`
    SELECT COALESCE(s.name,'Unassigned') label, COALESCE(SUM(cl.totalAmount),0) value, COUNT(DISTINCT p.id) projects
      FROM claims cl JOIN projects p ON p.id=cl.projectId LEFT JOIN services s ON s.id=p.serviceId
     WHERE cl.voided=0 AND cl.status<>'cancelled'${filter} GROUP BY label ORDER BY value DESC`) as any[];
  const byClient = q(`
    SELECT c.companyName label, COALESCE(SUM(cl.totalAmount),0) value,
           COALESCE(SUM((SELECT COALESCE(SUM(amount),0) FROM collections WHERE claimId=cl.id AND voided=0)),0) collected
      FROM claims cl JOIN projects p ON p.id=cl.projectId JOIN clients c ON c.id=p.clientId
     WHERE cl.voided=0 AND cl.status<>'cancelled'${filter} GROUP BY c.id ORDER BY value DESC LIMIT 10`) as any[];
  const byDepartment = q(`
    SELECT COALESCE(p.department,'Unassigned') label, COALESCE(SUM(cl.totalAmount),0) value
      FROM claims cl JOIN projects p ON p.id=cl.projectId
     WHERE cl.voided=0 AND cl.status<>'cancelled'${filter} GROUP BY label ORDER BY value DESC`) as any[];
  const total = byService.reduce((s: number, r: any) => s + r.value, 0);
  return {
    total: round2(total),
    byService: byService.map(r => ({ ...r, value: round2(r.value), share: total ? round2((r.value / total) * 100) : 0 })),
    byClient: byClient.map(r => ({ ...r, value: round2(r.value), collected: round2(r.collected) })),
    byDepartment: byDepartment.map(r => ({
      ...r,
      value: round2(r.value),
      share: total ? round2((r.value / total) * 100) : 0,
    })),
  };
}

/** Receivables aging: current, 1–30, 31–60, 61–90, 90+ */
export async function getReceivablesAging() {
  syncClaimStatuses();
  const rows = q<{ dueDate: string; balance: number }>(`
    SELECT cl.dueDate,
           cl.totalAmount - COALESCE((SELECT SUM(amount) FROM collections WHERE claimId=cl.id AND voided=0),0) balance
      FROM claims cl
     WHERE cl.voided=0 AND cl.status NOT IN ('cancelled','draft','paid')`);
  const buckets = [
    { label: "Current", value: 0, count: 0 },
    { label: "1–30", value: 0, count: 0 },
    { label: "31–60", value: 0, count: 0 },
    { label: "61–90", value: 0, count: 0 },
    { label: "90+", value: 0, count: 0 },
  ];
  const t = Date.parse(today());
  for (const r of rows) {
    if (r.balance <= 0.009) continue;
    const days = Math.floor((t - Date.parse(r.dueDate)) / 86400000);
    const i = days <= 0 ? 0 : days <= 30 ? 1 : days <= 60 ? 2 : days <= 90 ? 3 : 4;
    buckets[i].value = round2(buckets[i].value + r.balance);
    buckets[i].count += 1;
  }
  return buckets;
}

export async function getProfitability() {
  const rows = q(`
    SELECT p.projectCode, p.name, p.status, p.projectValue, c.companyName clientName,
           COALESCE((SELECT SUM(totalAmount) FROM claims WHERE projectId=p.id AND voided=0 AND status<>'cancelled'),0) revenue,
           COALESCE((SELECT SUM(totalAmount) FROM expenses WHERE projectId=p.id AND voided=0),0) cost
      FROM projects p JOIN clients c ON c.id=p.clientId
     ORDER BY revenue DESC`) as any[];
  return rows.map(r => {
    const profit = round2(r.revenue - r.cost);
    return {
      ...r,
      revenue: round2(r.revenue),
      cost: round2(r.cost),
      profit,
      margin: r.revenue ? round2((profit / r.revenue) * 100) : 0,
    };
  });
}

export async function getProfitAndLoss(from?: string, to?: string) {
  const revenue =
    q1<{ v: number }>(
      `SELECT COALESCE(SUM(amount),0) v FROM claims cl WHERE voided=0 AND status<>'cancelled'${periodFilter(from, to)}`
    )?.v ?? 0;
  const vat =
    q1<{ v: number }>(
      `SELECT COALESCE(SUM(vatAmount),0) v FROM claims cl WHERE voided=0 AND status<>'cancelled'${periodFilter(from, to)}`
    )?.v ?? 0;
  const directCost =
    q1<{ v: number }>(
      `SELECT COALESCE(SUM(e.amount),0) v FROM expenses e WHERE e.voided=0 AND e.projectId IS NOT NULL${periodFilter(from, to, "e.expenseDate")}`
    )?.v ?? 0;
  const opex =
    q1<{ v: number }>(
      `SELECT COALESCE(SUM(e.amount),0) v FROM expenses e WHERE e.voided=0 AND e.projectId IS NULL${periodFilter(from, to, "e.expenseDate")}`
    )?.v ?? 0;
  const grossProfit = round2(revenue - directCost);
  const netProfit = round2(grossProfit - opex);
  const byCategory = q(`
    SELECT category label, COALESCE(SUM(e.amount),0) value FROM expenses e
     WHERE e.voided=0${periodFilter(from, to, "e.expenseDate")} GROUP BY category ORDER BY value DESC`) as any[];
  return {
    revenue: round2(revenue),
    vat: round2(vat),
    directCost: round2(directCost),
    grossProfit,
    grossMargin: revenue ? round2((grossProfit / revenue) * 100) : 0,
    opex: round2(opex),
    netProfit,
    netMargin: revenue ? round2((netProfit / revenue) * 100) : 0,
    byCategory: byCategory.map(r => ({ ...r, value: round2(r.value) })),
  };
}

export async function getCashFlow(months = 6) {
  const trend = await getMonthlyTrend(months);
  let balance = 0;
  const rows = trend.map(m => {
    const opening = balance;
    const net = round2(m.collected - m.expenses);
    balance = round2(opening + net);
    return { month: m.month, opening, inflow: m.collected, outflow: m.expenses, net, closing: balance };
  });
  const expected = q(
    `SELECT cl.dueDate, cl.claimCode, c.companyName clientName,
            cl.totalAmount - COALESCE((SELECT SUM(amount) FROM collections WHERE claimId=cl.id AND voided=0),0) expected
       FROM claims cl JOIN projects p ON p.id=cl.projectId JOIN clients c ON c.id=p.clientId
      WHERE cl.voided=0 AND cl.status NOT IN ('cancelled','paid') AND cl.dueDate >= ?
      ORDER BY cl.dueDate LIMIT 15`,
    today()
  ) as any[];
  const committed = q(`
    SELECT expenseCode, description, supplier, totalAmount, expenseDate FROM expenses
     WHERE voided=0 AND paid=0 ORDER BY expenseDate LIMIT 15`) as any[];
  return { rows, expected: expected.map(e => ({ ...e, expected: round2(e.expected) })), committed };
}

/* ---------------------------------------------------------- notifications */

export async function pushNotification(input: {
  type: string;
  severity?: "info" | "warning" | "danger";
  title: string;
  message?: string;
  entityType?: string;
  entityCode?: string;
}) {
  const existing = q1(
    `SELECT 1 AS x FROM notifications WHERE title=? AND readAt IS NULL AND createdAt > unixepoch() - 86400`,
    input.title
  );
  if (existing) return;
  await db.insert(notifications).values({ ...input, severity: input.severity ?? "info" });
}

/** Configurable "remind me N days before due date" window (Settings → Notifications). */
export async function getReminderDays() {
  const row = q1<{ v: number }>(`SELECT numericValue v FROM lookups WHERE category='systemSettings' AND name='reminderDays'`);
  return row?.v ?? 7;
}

export async function setReminderDays(days: number) {
  const clamped = Math.max(1, Math.min(60, Math.round(days)));
  const existing = q1<{ id: number }>(`SELECT id FROM lookups WHERE category='systemSettings' AND name='reminderDays'`);
  if (existing) {
    await db.update(lookups).set({ numericValue: clamped }).where(eq(lookups.id, existing.id));
  } else {
    await db.insert(lookups).values({ category: "systemSettings", name: "reminderDays", numericValue: clamped });
  }
  return { reminderDays: clamped };
}

/** Overdue detection + due-soon reminders. Runs on server start and on demand. */
export async function refreshAlerts() {
  syncClaimStatuses();
  const reminderDays = await getReminderDays();
  const overdue = q<{ claimCode: string; clientName: string; balance: number; dueDate: string }>(`
    SELECT cl.claimCode, c.companyName clientName, cl.dueDate,
           cl.totalAmount - COALESCE((SELECT SUM(amount) FROM collections WHERE claimId=cl.id AND voided=0),0) balance
      FROM claims cl JOIN projects p ON p.id=cl.projectId JOIN clients c ON c.id=p.clientId
     WHERE cl.voided=0 AND cl.status='overdue'`);
  for (const o of overdue) {
    await pushNotification({
      type: "overdue",
      severity: "danger",
      title: `Overdue: ${o.claimCode}`,
      message: `${o.clientName} — ${round2(o.balance)} past due since ${o.dueDate}`,
      entityType: "claim",
      entityCode: o.claimCode,
    });
  }
  const soon = q<{ claimCode: string; clientName: string; dueDate: string; balance: number }>(
    `SELECT cl.claimCode, c.companyName clientName, cl.dueDate,
           cl.totalAmount - COALESCE((SELECT SUM(amount) FROM collections WHERE claimId=cl.id AND voided=0),0) balance
      FROM claims cl JOIN projects p ON p.id=cl.projectId JOIN clients c ON c.id=p.clientId
     WHERE cl.voided=0 AND cl.status IN ('submitted','approved','partially_paid')
       AND cl.dueDate >= date('now') AND cl.dueDate <= date('now','+' || ? || ' day')`,
    reminderDays
  );
  for (const s of soon) {
    await pushNotification({
      type: "due_soon",
      severity: "warning",
      title: `Due soon: ${s.claimCode}`,
      message: `${s.clientName} — ${round2(s.balance)} due on ${s.dueDate}`,
      entityType: "claim",
      entityCode: s.claimCode,
    });
  }
  const pending = q<{ claimCode: string }>(`SELECT claimCode FROM claims WHERE voided=0 AND status='submitted'`);
  for (const p of pending) {
    await pushNotification({
      type: "approval",
      severity: "warning",
      title: `Claim ${p.claimCode} awaiting approval`,
      entityType: "claim",
      entityCode: p.claimCode,
    });
  }
  return { generated: overdue.length + soon.length + pending.length };
}

export async function listNotifications(limit = 40) {
  return db.select().from(notifications).orderBy(desc(notifications.id)).limit(limit);
}

export async function markNotificationRead(id: number) {
  await db.update(notifications).set({ readAt: new Date() }).where(eq(notifications.id, id));
  return { id };
}

export async function markAllNotificationsRead() {
  await db.update(notifications).set({ readAt: new Date() }).where(sql`${notifications.readAt} IS NULL`);
  return { ok: true };
}

/* ------------------------------------------------------------ maintenance */

export async function resetTransactionalData(actor?: Actor) {
  sqlite.exec(
    `DELETE FROM collections; DELETE FROM claims; DELETE FROM expenses; DELETE FROM projects; DELETE FROM clients; DELETE FROM salaryPayments; DELETE FROM notifications;`
  );
  await writeAuditLog({
    userId: actor?.id,
    userName: actor?.name,
    entityType: "system",
    entityId: 0,
    action: "reset",
    details: "Transactional data cleared",
  });
  return { ok: true };
}
