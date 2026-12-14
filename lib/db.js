// Postgres everywhere: Neon in production (DATABASE_URL), in-process PGlite locally.
import { neon } from '@neondatabase/serverless';

const SCHEMA = `
CREATE TABLE IF NOT EXISTS settings (key text PRIMARY KEY, value jsonb NOT NULL);
CREATE TABLE IF NOT EXISTS users (
  id serial PRIMARY KEY, name text NOT NULL, role text NOT NULL DEFAULT 'member',
  revoked boolean NOT NULL DEFAULT false, created_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS invites (
  id serial PRIMARY KEY, token_hash text UNIQUE NOT NULL, name text NOT NULL,
  expires_at timestamptz NOT NULL, used_at timestamptz, revoked boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS sessions (
  id serial PRIMARY KEY, user_id int NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash text UNIQUE NOT NULL, expires_at timestamptz NOT NULL);
CREATE TABLE IF NOT EXISTS wines (
  id serial PRIMARY KEY, barcode text, name text NOT NULL, vintage text,
  reference_price numeric, reference_source text, claim_price numeric,
  quantity int NOT NULL DEFAULT 0, created_at timestamptz NOT NULL DEFAULT now());
ALTER TABLE wines ADD COLUMN IF NOT EXISTS image_url text;
ALTER TABLE wines ADD COLUMN IF NOT EXISTS label_image text;
ALTER TABLE wines ADD COLUMN IF NOT EXISTS lookup_state text NOT NULL DEFAULT 'done';
ALTER TABLE wines ADD COLUMN IF NOT EXISTS name_pending boolean NOT NULL DEFAULT false;
ALTER TABLE wines ADD COLUMN IF NOT EXISTS lookup_note text;
ALTER TABLE wines ADD COLUMN IF NOT EXISTS updated_at timestamptz NOT NULL DEFAULT now();
CREATE INDEX IF NOT EXISTS wines_barcode ON wines(barcode);
CREATE TABLE IF NOT EXISTS sales (
  id serial PRIMARY KEY, wine_id int REFERENCES wines(id), wine_name text NOT NULL,
  qty int NOT NULL, unit_cost numeric NOT NULL, unit_markup numeric NOT NULL,
  unit_price numeric NOT NULL, sold_by text NOT NULL, sold_at timestamptz NOT NULL DEFAULT now());
`;

let ready;
async function init() {
  if (process.env.DATABASE_URL) {
    const sql = neon(process.env.DATABASE_URL);
    const run = async (text, params = []) => sql(text, params); // driver 0.10: sql(text, params) returns the rows
    for (const stmt of SCHEMA.split(';').map((s) => s.trim()).filter(Boolean)) await run(stmt);
    return run;
  }
  const { PGlite } = await import('@electric-sql/pglite');
  const dir = process.env.PGLITE_DIR || '.data/pglite';
  (await import('node:fs')).mkdirSync(dir, { recursive: true });
  const db = new PGlite(dir);
  await db.exec(SCHEMA);
  return async (text, params = []) => (await db.query(text, params)).rows;
}

export async function q(text, params = []) {
  if (!ready) ready = init().catch((e) => { ready = null; throw e; });
  const run = await ready;
  return run(text, params);
}

export async function getSetting(key, fallback) {
  const r = await q('SELECT value FROM settings WHERE key=$1', [key]);
  return r.length ? r[0].value : fallback;
}
export async function setSetting(key, value) {
  await q('INSERT INTO settings(key,value) VALUES($1,$2::jsonb) ON CONFLICT(key) DO UPDATE SET value=EXCLUDED.value', [key, JSON.stringify(value)]);
}
