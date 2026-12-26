// Usage:
//   npm run db:migrate   apply new files in db/migrations (in name order)
//   npm run db:reset     drop everything, apply all migrations, load demo data
import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { pool } from '../src/db.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const reset = process.argv.includes('--reset');

async function migrate() {
  if (reset) {
    await pool.query('DROP SCHEMA IF EXISTS public CASCADE; CREATE SCHEMA public;');
    console.log('Database reset.');
  }
  await pool.query(
    'CREATE TABLE IF NOT EXISTS schema_migrations (file text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())'
  );
  const applied = new Set((await pool.query('SELECT file FROM schema_migrations')).rows.map((r) => r.file));
  const files = fs.readdirSync(path.join(here, 'migrations')).filter((f) => f.endsWith('.sql')).sort();

  for (const file of files) {
    if (applied.has(file)) continue;
    const sql = fs.readFileSync(path.join(here, 'migrations', file), 'utf8');
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      await client.query(sql);
      await client.query('INSERT INTO schema_migrations (file) VALUES ($1)', [file]);
      await client.query('COMMIT');
      console.log(`Applied ${file}`);
    } catch (err) {
      await client.query('ROLLBACK');
      throw new Error(`Migration ${file} failed: ${err.message}`);
    } finally {
      client.release();
    }
  }
}

// Each module may have src/modules/<name>/seed.js exporting { order, seed(db) }.
async function seed() {
  const modulesDir = path.join(here, '..', 'src', 'modules');
  const seeds = [];
  for (const name of fs.readdirSync(modulesDir)) {
    const file = path.join(modulesDir, name, 'seed.js');
    if (fs.existsSync(file)) seeds.push({ name, ...(await import(pathToFileURL(file).href)) });
  }
  seeds.sort((a, b) => a.order - b.order);
  for (const s of seeds) {
    await s.seed(pool);
    console.log(`Seeded ${s.name}`);
  }
}

try {
  await migrate();
  if (reset) await seed();
  console.log('Done.');
} catch (err) {
  console.error(err.message);
  process.exitCode = 1;
} finally {
  await pool.end();
}
