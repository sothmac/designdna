import Database from "better-sqlite3";
import path from "node:path";
import { dataDir } from "@/lib/paths";

let instance: Database.Database | null = null;
let instancePath: string | null = null;

const MIGRATIONS: string[] = [
  `CREATE TABLE IF NOT EXISTS analyses (
     id TEXT PRIMARY KEY,
     url TEXT NOT NULL,
     final_url TEXT,
     title TEXT,
     status TEXT NOT NULL,
     mode TEXT NOT NULL,
     settings_json TEXT NOT NULL,
     error TEXT,
     created_at TEXT NOT NULL,
     finished_at TEXT,
     palette_json TEXT,
     screenshot_path TEXT,
     result_json TEXT,
     edits_json TEXT
   );
   CREATE INDEX IF NOT EXISTS idx_analyses_created ON analyses(created_at DESC);
   CREATE TABLE IF NOT EXISTS app_settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);`,
];

export function getDb(file?: string): Database.Database {
  const target = file ?? path.join(dataDir(), "designdna.sqlite");
  if (instance && instancePath === target) return instance;
  closeDb();
  const db = new Database(target);
  db.pragma("journal_mode = WAL");
  db.pragma("foreign_keys = ON");
  const version = db.pragma("user_version", { simple: true }) as number;
  for (let i = version; i < MIGRATIONS.length; i++) {
    db.exec(MIGRATIONS[i]!);
    db.pragma(`user_version = ${i + 1}`);
  }
  instance = db;
  instancePath = target;
  return db;
}

export function closeDb(): void {
  instance?.close();
  instance = null;
  instancePath = null;
}
