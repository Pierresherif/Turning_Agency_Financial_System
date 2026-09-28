/**
 * A drop-in stand-in for the `better-sqlite3` package, built on Node's own
 * built-in `node:sqlite` module instead.
 *
 * Why this exists: `better-sqlite3` ships a native addon that has to be
 * downloaded (or compiled) for the exact Node version/OS/CPU combination in
 * use. Brand-new Node releases (the kind a fresh nodejs.org download gives
 * you) often don't have a prebuilt binary yet, and compiling one requires
 * Python + a C++ toolchain that most machines don't have installed — which
 * is exactly the "'node-gyp' is not recognized" failure this replaces.
 *
 * `node:sqlite` ships inside Node itself (stable from Node 22.5+), so there
 * is nothing to download or compile — the app works the moment Node is
 * installed, on Windows, macOS or Linux, on any recent Node version.
 *
 * Only the handful of methods this project actually uses are implemented,
 * matching better-sqlite3's shapes closely enough that drizzle-orm's
 * `drizzle-orm/better-sqlite3` driver works against it unmodified.
 */
import { createRequire } from "node:module";

// Loaded via createRequire (not a static `import`) so bundlers/test runners
// that pre-process import specifiers (Vite/Vitest) don't try to resolve
// "node:sqlite" themselves — this always goes straight to Node at runtime.
const { DatabaseSync } = createRequire(import.meta.url)("node:sqlite") as typeof import("node:sqlite");

type NodeStatement = InstanceType<typeof DatabaseSync>["prepare"] extends (...a: any) => infer R ? R : never;

class StatementShim {
  constructor(private stmt: NodeStatement) {}

  run(...params: unknown[]) {
    return this.stmt.run(...(params as any[]));
  }

  all(...params: unknown[]) {
    return this.stmt.all(...(params as any[]));
  }

  get(...params: unknown[]) {
    return this.stmt.get(...(params as any[]));
  }

  /** Mirrors better-sqlite3's `.raw()` — returns rows as arrays instead of objects. */
  raw() {
    const stmt = this.stmt;
    return {
      all: (...params: unknown[]) => {
        stmt.setReturnArrays(true);
        try {
          return stmt.all(...(params as any[]));
        } finally {
          stmt.setReturnArrays(false);
        }
      },
      get: (...params: unknown[]) => {
        stmt.setReturnArrays(true);
        try {
          return stmt.get(...(params as any[]));
        } finally {
          stmt.setReturnArrays(false);
        }
      },
    };
  }
}

export default class DatabaseShim {
  private db: InstanceType<typeof DatabaseSync>;

  constructor(filename: string) {
    this.db = new DatabaseSync(filename);
  }

  exec(sql: string) {
    this.db.exec(sql);
    return this;
  }

  /** better-sqlite3's `.pragma("foo = bar")` shorthand. */
  pragma(statement: string) {
    this.db.exec(`PRAGMA ${statement}`);
    return undefined;
  }

  prepare(sql: string) {
    return new StatementShim(this.db.prepare(sql));
  }

  close() {
    this.db.close();
  }
}
