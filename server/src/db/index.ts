import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import pg from 'pg';
import { PGlite } from '@electric-sql/pglite';
import { config } from '../config.js';
import { SCHEMA_SQL } from './schema.js';

export interface QueryResult<T = Record<string, unknown>> {
  rows: T[];
  rowCount: number;
}

export interface DbClient {
  kind: 'postgres' | 'pglite';
  query<T = Record<string, unknown>>(sql: string, params?: unknown[]): Promise<QueryResult<T>>;
  exec(sql: string): Promise<void>;
  close(): Promise<void>;
}

let activeDb: DbClient | null = null;

export async function initDb(options?: { memory?: boolean; databaseUrl?: string }): Promise<DbClient> {
  if (activeDb && !options) return activeDb;

  const dbUrl = options?.databaseUrl ?? config.databaseUrl;
  let client: DbClient;

  if (dbUrl && !options?.memory) {
    const pool = new pg.Pool({
      connectionString: dbUrl,
      max: 15,
      idleTimeoutMillis: 30_000,
      ssl: dbUrl.includes('localhost') || dbUrl.includes('127.0.0.1') ? false : { rejectUnauthorized: false },
    });
    client = {
      kind: 'postgres',
      async query<T = Record<string, unknown>>(sql: string, params?: unknown[]) {
        const res = await pool.query(sql, params as unknown[]);
        return { rows: res.rows as T[], rowCount: res.rowCount ?? res.rows.length };
      },
      async exec(sql: string) {
        await pool.query(sql);
      },
      async close() {
        await pool.end();
      },
    };
  } else {
    const useMemory = options?.memory ?? config.isTest;
    let instance: PGlite;
    if (useMemory) {
      instance = new PGlite();
    } else {
      fs.mkdirSync(path.dirname(config.pgliteDir), { recursive: true });
      instance = new PGlite(config.pgliteDir);
    }
    await instance.waitReady;
    client = {
      kind: 'pglite',
      async query<T = Record<string, unknown>>(sql: string, params?: unknown[]) {
        const res = await instance.query<T>(sql, params);
        return { rows: res.rows, rowCount: res.affectedRows ?? res.rows.length };
      },
      async exec(sql: string) {
        await instance.exec(sql);
      },
      async close() {
        await instance.close();
      },
    };
  }

  await client.exec(SCHEMA_SQL);
  await seedBaseData(client);

  if (!options?.memory) {
    activeDb = client;
  }
  return client;
}

export function getDb(): DbClient {
  if (!activeDb) {
    throw new Error('Database not initialized. Call initDb() first.');
  }
  return activeDb;
}

export function setDbForTests(client: DbClient | null) {
  activeDb = client;
}

async function seedBaseData(db: DbClient) {
  // Seed admin user
  const adminCheck = await db.query<{ id: string }>('SELECT id FROM users WHERE email = $1', [
    config.adminEmail.toLowerCase(),
  ]);
  if (adminCheck.rows.length === 0) {
    const hash = await bcrypt.hash(config.adminPassword, 10);
    await db.query(
      `INSERT INTO users (id, email, password_hash, name, role)
       VALUES ($1, $2, $3, $4, 'admin')
       ON CONFLICT (email) DO NOTHING`,
      [crypto.randomUUID(), config.adminEmail.toLowerCase(), hash, config.adminName]
    );
  }

  // Seed demo fan user
  const fanCheck = await db.query<{ id: string }>('SELECT id FROM users WHERE email = $1', [
    config.demoFanEmail.toLowerCase(),
  ]);
  if (fanCheck.rows.length === 0) {
    const hash = await bcrypt.hash(config.demoFanPassword, 10);
    await db.query(
      `INSERT INTO users (id, email, password_hash, name, role)
       VALUES ($1, $2, $3, $4, 'fan')
       ON CONFLICT (email) DO NOTHING`,
      [crypto.randomUUID(), config.demoFanEmail.toLowerCase(), hash, config.demoFanName]
    );
  }

  // Seed always-live demo match
  await db.query(
    `INSERT INTO matches (id, title, team_a, team_a_short, team_b, team_b_short, venue, overs_per_innings, status, current_round, current_innings)
     VALUES ('demo', 'T20 Live Clash · IND XI vs AUS XI', 'India XI', 'IND', 'Australia XI', 'AUS', 'Wankhede Stadium, Mumbai', 5, 'live', 1, 1)
     ON CONFLICT (id) DO NOTHING`
  );

  // Seed secondary match (paused by default so admin can test POST /simulate manually)
  await db.query(
    `INSERT INTO matches (id, title, team_a, team_a_short, team_b, team_b_short, venue, overs_per_innings, status, current_round, current_innings)
     VALUES ('ind-vs-eng', 'Super Over Series · IND XI vs ENG XI', 'India XI', 'IND', 'England XI', 'ENG', 'M. Chinnaswamy Stadium, Bengaluru', 5, 'paused', 1, 1)
     ON CONFLICT (id) DO NOTHING`
  );
}
