/**
 * Turning Agency - Financial Management System
 * Database schema (SQLite / Drizzle ORM).
 *
 * Relationship chain required by the spec:
 *   CLIENT -> PROJECT -> CLAIM -> COLLECTION   (+ EXPENSE -> PROJECT)
 */
import { sql } from "drizzle-orm";
import { integer, real, sqliteTable, text } from "drizzle-orm/sqlite-core";

const now = sql`(unixepoch())`;

/* ------------------------------------------------------------------ users */
export const users = sqliteTable("users", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  openId: text("openId").notNull().unique(),
  name: text("name"),
  email: text("email"),
  loginMethod: text("loginMethod"),
  role: text("role", { enum: ["admin", "finance", "account_manager", "sales", "management", "user"] })
    .default("user")
    .notNull(),
  /** Set when this account was granted from an employee record (Employees → Grant access). */
  employeeId: integer("employeeId"),
  /** Salted+hashed local login password (server/_core/password.ts). Null = no password required yet. */
  passwordHash: text("passwordHash"),
  createdAt: integer("createdAt", { mode: "timestamp" }).default(now).notNull(),
  updatedAt: integer("updatedAt", { mode: "timestamp" }).default(now).notNull(),
  lastSignedIn: integer("lastSignedIn", { mode: "timestamp" }).default(now).notNull(),
});
export type User = typeof users.$inferSelect;
export type InsertUser = typeof users.$inferInsert;

/* ------------------------------------------------- master data / lookups */
/** Generic master-data list: departments, industries, payment methods, ... */
export const lookups = sqliteTable("lookups", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  category: text("category").notNull(), // department | clientType | industry | leadSource | paymentMethod | expenseCategory | vatRate
  name: text("name").notNull(),
  nameAr: text("nameAr"),
  numericValue: real("numericValue").default(0),
  sortOrder: integer("sortOrder").default(0).notNull(),
  active: integer("active").default(1).notNull(),
  createdAt: integer("createdAt", { mode: "timestamp" }).default(now).notNull(),
});
export type Lookup = typeof lookups.$inferSelect;
export type InsertLookup = typeof lookups.$inferInsert;

/** Singleton internal config values (e.g. the local-login session signing secret). Not user-editable data. */
export const appSettings = sqliteTable("appSettings", {
  key: text("key").primaryKey(),
  value: text("value").notNull(),
});
export type AppSetting = typeof appSettings.$inferSelect;

export const services = sqliteTable("services", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  serviceCode: text("serviceCode").notNull().unique(),
  name: text("name").notNull(),
  nameAr: text("nameAr"),
  department: text("department").notNull(),
  revenueType: text("revenueType"),
  costType: text("costType"),
  active: integer("active").default(1).notNull(),
  createdAt: integer("createdAt", { mode: "timestamp" }).default(now).notNull(),
});
export type Service = typeof services.$inferSelect;
export type InsertService = typeof services.$inferInsert;

/* ---------------------------------------------------------------- clients */
export const clients = sqliteTable("clients", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  clientCode: text("clientCode").notNull().unique(),
  companyName: text("companyName").notNull(),
  companyNameAr: text("companyNameAr"),
  clientType: text("clientType"),
  industry: text("industry"),
  contactPerson: text("contactPerson"),
  jobTitle: text("jobTitle"),
  email: text("email"),
  phone: text("phone"),
  website: text("website"),
  address: text("address"),
  country: text("country"),
  city: text("city"),
  taxNumber: text("taxNumber"),
  commercialRegistration: text("commercialRegistration"),
  accountManager: text("accountManager"),
  salesRepresentative: text("salesRepresentative"),
  leadSource: text("leadSource"),
  contractStart: text("contractStart"),
  contractEnd: text("contractEnd"),
  paymentTermsDays: integer("paymentTermsDays").default(30).notNull(),
  creditLimit: real("creditLimit").default(0).notNull(),
  preferredPaymentMethod: text("preferredPaymentMethod"),
  active: integer("active").default(1).notNull(),
  notes: text("notes"),
  createdAt: integer("createdAt", { mode: "timestamp" }).default(now).notNull(),
  updatedAt: integer("updatedAt", { mode: "timestamp" }).default(now).notNull(),
});
export type Client = typeof clients.$inferSelect;
export type InsertClient = typeof clients.$inferInsert;

/* --------------------------------------------------------------- projects */
export const PROJECT_STATUSES = ["new", "in_progress", "on_hold", "completed", "cancelled"] as const;

export const projects = sqliteTable("projects", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  projectCode: text("projectCode").notNull().unique(),
  clientId: integer("clientId").notNull().references(() => clients.id),
  serviceId: integer("serviceId").references(() => services.id),
  name: text("name").notNull(),
  description: text("description"),
  department: text("department"),
  status: text("status", { enum: PROJECT_STATUSES }).default("new").notNull(),
  projectValue: real("projectValue").default(0).notNull(),
  progress: integer("progress").default(0).notNull(),
  startDate: text("startDate"),
  endDate: text("endDate"),
  accountManager: text("accountManager"),
  salesRepresentative: text("salesRepresentative"),
  createdAt: integer("createdAt", { mode: "timestamp" }).default(now).notNull(),
  updatedAt: integer("updatedAt", { mode: "timestamp" }).default(now).notNull(),
});
export type Project = typeof projects.$inferSelect;
export type InsertProject = typeof projects.$inferInsert;

/* ----------------------------------------------------------------- claims */
export const CLAIM_STATUSES = [
  "draft",
  "submitted",
  "approved",
  "partially_paid",
  "paid",
  "overdue",
  "cancelled",
] as const;

export const claims = sqliteTable("claims", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  claimCode: text("claimCode").notNull().unique(),
  projectId: integer("projectId").notNull().references(() => projects.id),
  claimDate: text("claimDate").notNull(),
  dueDate: text("dueDate").notNull(),
  description: text("description").notNull(),
  amount: real("amount").notNull(),
  vatRate: real("vatRate").default(0).notNull(),
  vatAmount: real("vatAmount").default(0).notNull(),
  totalAmount: real("totalAmount").notNull(),
  status: text("status", { enum: CLAIM_STATUSES }).default("draft").notNull(),
  notes: text("notes"),
  attachmentUrl: text("attachmentUrl"),
  approvedBy: integer("approvedBy"),
  approvedAt: integer("approvedAt", { mode: "timestamp" }),
  voided: integer("voided").default(0).notNull(),
  createdAt: integer("createdAt", { mode: "timestamp" }).default(now).notNull(),
  updatedAt: integer("updatedAt", { mode: "timestamp" }).default(now).notNull(),
});
export type Claim = typeof claims.$inferSelect;
export type InsertClaim = typeof claims.$inferInsert;

/* ------------------------------------------------------------ collections */
export const collections = sqliteTable("collections", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  collectionCode: text("collectionCode").notNull().unique(),
  claimId: integer("claimId").notNull().references(() => claims.id),
  collectionDate: text("collectionDate").notNull(),
  amount: real("amount").notNull(),
  paymentMethod: text("paymentMethod"),
  referenceNumber: text("referenceNumber"),
  notes: text("notes"),
  attachmentUrl: text("attachmentUrl"),
  voided: integer("voided").default(0).notNull(),
  createdAt: integer("createdAt", { mode: "timestamp" }).default(now).notNull(),
});
export type Collection = typeof collections.$inferSelect;
export type InsertCollection = typeof collections.$inferInsert;

/* --------------------------------------------------------------- expenses */
export const expenses = sqliteTable("expenses", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  expenseCode: text("expenseCode").notNull().unique(),
  projectId: integer("projectId").references(() => projects.id),
  expenseDate: text("expenseDate").notNull(),
  postingDate: text("postingDate"),
  category: text("category").notNull(),
  subcategory: text("subcategory"),
  supplier: text("supplier"),
  description: text("description").notNull(),
  amount: real("amount").notNull(),
  vatRate: real("vatRate").default(0).notNull(),
  vatAmount: real("vatAmount").default(0).notNull(),
  totalAmount: real("totalAmount").notNull(),
  paymentMethod: text("paymentMethod"),
  referenceNumber: text("referenceNumber"),
  paid: integer("paid").default(0).notNull(),
  attachmentUrl: text("attachmentUrl"),
  voided: integer("voided").default(0).notNull(),
  createdAt: integer("createdAt", { mode: "timestamp" }).default(now).notNull(),
  updatedAt: integer("updatedAt", { mode: "timestamp" }).default(now).notNull(),
});
export type Expense = typeof expenses.$inferSelect;
export type InsertExpense = typeof expenses.$inferInsert;

/* -------------------------------------------------------------- employees */
export const EMPLOYEE_STATUSES = ["active", "on_leave", "terminated"] as const;

export const employees = sqliteTable("employees", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  employeeCode: text("employeeCode").notNull().unique(),
  name: text("name").notNull(),
  nameAr: text("nameAr"),
  position: text("position"),
  department: text("department"),
  email: text("email"),
  phone: text("phone"),
  nationalId: text("nationalId"),
  address: text("address"),
  hireDate: text("hireDate"),
  terminationDate: text("terminationDate"),
  baseSalary: real("baseSalary").default(0).notNull(),
  paymentMethod: text("paymentMethod"),
  bankAccount: text("bankAccount"),
  status: text("status", { enum: EMPLOYEE_STATUSES }).default("active").notNull(),
  notes: text("notes"),
  createdAt: integer("createdAt", { mode: "timestamp" }).default(now).notNull(),
  updatedAt: integer("updatedAt", { mode: "timestamp" }).default(now).notNull(),
});
export type Employee = typeof employees.$inferSelect;
export type InsertEmployee = typeof employees.$inferInsert;

/* --------------------------------------------------------- salary payments */
export const salaryPayments = sqliteTable("salaryPayments", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  paymentCode: text("paymentCode").notNull().unique(),
  employeeId: integer("employeeId").notNull().references(() => employees.id),
  periodMonth: text("periodMonth").notNull(), // YYYY-MM
  baseSalary: real("baseSalary").notNull(),
  bonuses: real("bonuses").default(0).notNull(),
  deductions: real("deductions").default(0).notNull(),
  netAmount: real("netAmount").notNull(),
  paymentDate: text("paymentDate").notNull(),
  paymentMethod: text("paymentMethod"),
  referenceNumber: text("referenceNumber"),
  notes: text("notes"),
  /** Base64 data URI of the uploaded payslip/receipt photo. Required for new payments. */
  attachmentUrl: text("attachmentUrl"),
  expenseId: integer("expenseId"), // linked expense row so payroll shows in P&L / cash flow
  voided: integer("voided").default(0).notNull(),
  createdAt: integer("createdAt", { mode: "timestamp" }).default(now).notNull(),
});
export type SalaryPayment = typeof salaryPayments.$inferSelect;
export type InsertSalaryPayment = typeof salaryPayments.$inferInsert;

/* ------------------------------------------------------- audit + alerts */
export const auditLogs = sqliteTable("auditLogs", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  userId: integer("userId"),
  userName: text("userName"),
  entityType: text("entityType").notNull(),
  entityId: integer("entityId").notNull(),
  entityCode: text("entityCode"),
  action: text("action").notNull(),
  details: text("details"),
  createdAt: integer("createdAt", { mode: "timestamp" }).default(now).notNull(),
});
export type AuditLog = typeof auditLogs.$inferSelect;
export type InsertAuditLog = typeof auditLogs.$inferInsert;

export const notifications = sqliteTable("notifications", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  type: text("type").notNull(), // overdue | due_soon | approval | paid | alert
  severity: text("severity", { enum: ["info", "warning", "danger"] }).default("info").notNull(),
  title: text("title").notNull(),
  message: text("message"),
  entityType: text("entityType"),
  entityCode: text("entityCode"),
  readAt: integer("readAt", { mode: "timestamp" }),
  createdAt: integer("createdAt", { mode: "timestamp" }).default(now).notNull(),
});
export type Notification = typeof notifications.$inferSelect;
export type InsertNotification = typeof notifications.$inferInsert;
