import { DatabaseSync, type SQLInputValue } from "node:sqlite";
import type { Db, Value } from "../store/db.ts";

/** Node's built-in SQLite, standing in for a Durable Object's. */
export class NodeDb implements Db {
  private readonly db = new DatabaseSync(":memory:");
  private depth = 0;

  all<T>(sql: string, ...args: Value[]): T[] {
    return this.db.prepare(sql).all(...(args as SQLInputValue[])).map((row) => ({ ...row })) as T[];
  }

  run(sql: string, ...args: Value[]): void {
    if (args.length === 0) this.db.exec(sql);
    else this.db.prepare(sql).run(...(args as SQLInputValue[]));
  }

  tx<T>(fn: () => T): T {
    const name = `s${this.depth++}`;
    this.db.exec(`SAVEPOINT ${name}`);
    try {
      const result = fn();
      this.db.exec(`RELEASE ${name}`);
      return result;
    } catch (error) {
      this.db.exec(`ROLLBACK TO ${name}; RELEASE ${name}`);
      throw error;
    } finally {
      this.depth--;
    }
  }

  dump(): string {
    const tables = this.all<{ name: string }>("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'");
    return tables.map((t) => `${t.name}: ${JSON.stringify(this.all(`SELECT * FROM ${t.name}`))}`).join("\n");
  }
}
