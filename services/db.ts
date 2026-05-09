import Database from "better-sqlite3";
import path from "path";
import { dataDir } from "./paths.ts";

export const dbPath = path.join(dataDir, "pod_system.db");
export const db = new Database(dbPath);

// Enable foreign key enforcement (SQLite has this OFF by default)
db.exec("PRAGMA foreign_keys = ON");
db.exec("PRAGMA journal_mode = WAL"); // Better concurrent write performance
