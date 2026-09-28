/**
 * Local-first database bootstrap.
 *
 * The system stores everything in a single SQLite file (default: ./data/turning-agency.db).
 * That means: no external database server to install, and every record you create
 * survives a page refresh AND a full restart of the app.
 *
 * Override the location with DATABASE_FILE=/some/path.db in .env if you want.
 */
import { drizzle } from "drizzle-orm/better-sqlite3";
import fs from "node:fs";
import path from "node:path";
import * as schema from "../drizzle/schema";
import Database from "./sqlite-shim";

const DEFAULT_FILE = path.resolve(process.cwd(), "data", "turning-agency.db");
const FILE = process.env.DATABASE_FILE ? path.resolve(process.env.DATABASE_FILE) : DEFAULT_FILE;

const DDL = `
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  openId TEXT NOT NULL UNIQUE,
  name TEXT,
  email TEXT,
  loginMethod TEXT,
  role TEXT NOT NULL DEFAULT 'user',
  employeeId INTEGER,
  passwordHash TEXT,
  createdAt INTEGER NOT NULL DEFAULT (unixepoch()),
  updatedAt INTEGER NOT NULL DEFAULT (unixepoch()),
  lastSignedIn INTEGER NOT NULL DEFAULT (unixepoch())
);

CREATE TABLE IF NOT EXISTS appSettings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS lookups (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  category TEXT NOT NULL,
  name TEXT NOT NULL,
  nameAr TEXT,
  numericValue REAL DEFAULT 0,
  sortOrder INTEGER NOT NULL DEFAULT 0,
  active INTEGER NOT NULL DEFAULT 1,
  createdAt INTEGER NOT NULL DEFAULT (unixepoch())
);
CREATE UNIQUE INDEX IF NOT EXISTS lookups_category_name ON lookups (category, name);

CREATE TABLE IF NOT EXISTS services (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  serviceCode TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  nameAr TEXT,
  department TEXT NOT NULL,
  revenueType TEXT,
  costType TEXT,
  active INTEGER NOT NULL DEFAULT 1,
  createdAt INTEGER NOT NULL DEFAULT (unixepoch())
);

CREATE TABLE IF NOT EXISTS clients (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  clientCode TEXT NOT NULL UNIQUE,
  companyName TEXT NOT NULL,
  companyNameAr TEXT,
  clientType TEXT,
  industry TEXT,
  contactPerson TEXT,
  jobTitle TEXT,
  email TEXT,
  phone TEXT,
  website TEXT,
  address TEXT,
  country TEXT,
  city TEXT,
  taxNumber TEXT,
  commercialRegistration TEXT,
  accountManager TEXT,
  salesRepresentative TEXT,
  leadSource TEXT,
  contractStart TEXT,
  contractEnd TEXT,
  paymentTermsDays INTEGER NOT NULL DEFAULT 30,
  creditLimit REAL NOT NULL DEFAULT 0,
  preferredPaymentMethod TEXT,
  active INTEGER NOT NULL DEFAULT 1,
  notes TEXT,
  createdAt INTEGER NOT NULL DEFAULT (unixepoch()),
  updatedAt INTEGER NOT NULL DEFAULT (unixepoch())
);

CREATE TABLE IF NOT EXISTS projects (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  projectCode TEXT NOT NULL UNIQUE,
  clientId INTEGER NOT NULL REFERENCES clients(id),
  serviceId INTEGER REFERENCES services(id),
  name TEXT NOT NULL,
  description TEXT,
  department TEXT,
  status TEXT NOT NULL DEFAULT 'new',
  projectValue REAL NOT NULL DEFAULT 0,
  progress INTEGER NOT NULL DEFAULT 0,
  startDate TEXT,
  endDate TEXT,
  accountManager TEXT,
  salesRepresentative TEXT,
  createdAt INTEGER NOT NULL DEFAULT (unixepoch()),
  updatedAt INTEGER NOT NULL DEFAULT (unixepoch())
);

CREATE TABLE IF NOT EXISTS claims (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  claimCode TEXT NOT NULL UNIQUE,
  projectId INTEGER NOT NULL REFERENCES projects(id),
  claimDate TEXT NOT NULL,
  dueDate TEXT NOT NULL,
  description TEXT NOT NULL,
  amount REAL NOT NULL,
  vatRate REAL NOT NULL DEFAULT 0,
  vatAmount REAL NOT NULL DEFAULT 0,
  totalAmount REAL NOT NULL,
  status TEXT NOT NULL DEFAULT 'draft',
  notes TEXT,
  attachmentUrl TEXT,
  approvedBy INTEGER,
  approvedAt INTEGER,
  voided INTEGER NOT NULL DEFAULT 0,
  createdAt INTEGER NOT NULL DEFAULT (unixepoch()),
  updatedAt INTEGER NOT NULL DEFAULT (unixepoch())
);

CREATE TABLE IF NOT EXISTS collections (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  collectionCode TEXT NOT NULL UNIQUE,
  claimId INTEGER NOT NULL REFERENCES claims(id),
  collectionDate TEXT NOT NULL,
  amount REAL NOT NULL,
  paymentMethod TEXT,
  referenceNumber TEXT,
  notes TEXT,
  attachmentUrl TEXT,
  voided INTEGER NOT NULL DEFAULT 0,
  createdAt INTEGER NOT NULL DEFAULT (unixepoch())
);

CREATE TABLE IF NOT EXISTS expenses (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  expenseCode TEXT NOT NULL UNIQUE,
  projectId INTEGER REFERENCES projects(id),
  expenseDate TEXT NOT NULL,
  postingDate TEXT,
  category TEXT NOT NULL,
  subcategory TEXT,
  supplier TEXT,
  description TEXT NOT NULL,
  amount REAL NOT NULL,
  vatRate REAL NOT NULL DEFAULT 0,
  vatAmount REAL NOT NULL DEFAULT 0,
  totalAmount REAL NOT NULL,
  paymentMethod TEXT,
  referenceNumber TEXT,
  paid INTEGER NOT NULL DEFAULT 0,
  attachmentUrl TEXT,
  voided INTEGER NOT NULL DEFAULT 0,
  createdAt INTEGER NOT NULL DEFAULT (unixepoch()),
  updatedAt INTEGER NOT NULL DEFAULT (unixepoch())
);

CREATE TABLE IF NOT EXISTS employees (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  employeeCode TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  nameAr TEXT,
  position TEXT,
  department TEXT,
  email TEXT,
  phone TEXT,
  nationalId TEXT,
  address TEXT,
  hireDate TEXT,
  terminationDate TEXT,
  baseSalary REAL NOT NULL DEFAULT 0,
  paymentMethod TEXT,
  bankAccount TEXT,
  status TEXT NOT NULL DEFAULT 'active',
  notes TEXT,
  createdAt INTEGER NOT NULL DEFAULT (unixepoch()),
  updatedAt INTEGER NOT NULL DEFAULT (unixepoch())
);

CREATE TABLE IF NOT EXISTS salaryPayments (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  paymentCode TEXT NOT NULL UNIQUE,
  employeeId INTEGER NOT NULL REFERENCES employees(id),
  periodMonth TEXT NOT NULL,
  baseSalary REAL NOT NULL,
  bonuses REAL NOT NULL DEFAULT 0,
  deductions REAL NOT NULL DEFAULT 0,
  netAmount REAL NOT NULL,
  paymentDate TEXT NOT NULL,
  paymentMethod TEXT,
  referenceNumber TEXT,
  notes TEXT,
  attachmentUrl TEXT,
  expenseId INTEGER,
  voided INTEGER NOT NULL DEFAULT 0,
  createdAt INTEGER NOT NULL DEFAULT (unixepoch())
);

CREATE TABLE IF NOT EXISTS auditLogs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  userId INTEGER,
  userName TEXT,
  entityType TEXT NOT NULL,
  entityId INTEGER NOT NULL,
  entityCode TEXT,
  action TEXT NOT NULL,
  details TEXT,
  createdAt INTEGER NOT NULL DEFAULT (unixepoch())
);

CREATE TABLE IF NOT EXISTS notifications (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  type TEXT NOT NULL,
  severity TEXT NOT NULL DEFAULT 'info',
  title TEXT NOT NULL,
  message TEXT,
  entityType TEXT,
  entityCode TEXT,
  readAt INTEGER,
  createdAt INTEGER NOT NULL DEFAULT (unixepoch())
);

CREATE INDEX IF NOT EXISTS idx_projects_client ON projects (clientId);
CREATE INDEX IF NOT EXISTS idx_claims_project ON claims (projectId);
CREATE INDEX IF NOT EXISTS idx_collections_claim ON collections (claimId);
CREATE INDEX IF NOT EXISTS idx_expenses_project ON expenses (projectId);
CREATE INDEX IF NOT EXISTS idx_salary_employee ON salaryPayments (employeeId);
`;

function open() {
  fs.mkdirSync(path.dirname(FILE), { recursive: true });
  const sqlite = new Database(FILE);
  sqlite.pragma("journal_mode = WAL");
  sqlite.pragma("foreign_keys = ON");
  sqlite.exec(DDL);
  migrate(sqlite);
  return sqlite;
}

/** Light, additive migrations for databases created by an earlier version of the app. */
function migrate(sqlite: InstanceType<typeof Database>) {
  const hasColumn = (table: string, column: string) =>
    (sqlite.prepare(`PRAGMA table_info(${table})`).all() as { name: string }[]).some(c => c.name === column);
  if (!hasColumn("users", "employeeId")) {
    sqlite.exec(`ALTER TABLE users ADD COLUMN employeeId INTEGER`);
  }
  if (!hasColumn("users", "passwordHash")) {
    sqlite.exec(`ALTER TABLE users ADD COLUMN passwordHash TEXT`);
  }
  if (!hasColumn("salaryPayments", "attachmentUrl")) {
    sqlite.exec(`ALTER TABLE salaryPayments ADD COLUMN attachmentUrl TEXT`);
  }
}

export const sqlite = open();
export const db = drizzle(sqlite, { schema });
export const DB_FILE = FILE;

console.log(`[database] SQLite ready at ${FILE}`);
