import pg from 'pg';

// Return BIGINT and NUMERIC as JS numbers (our values stay far below 2^53)
// and DATE as a plain 'YYYY-MM-DD' string so it never shifts by time zone.
pg.types.setTypeParser(20, (v) => Number.parseInt(v, 10));
pg.types.setTypeParser(1700, (v) => Number.parseFloat(v));
pg.types.setTypeParser(1082, (v) => v);

export const pool = new pg.Pool({
  connectionString: process.env.DATABASE_URL ?? 'postgres://firstgear:firstgear@localhost:5432/firstgear',
  max: 10,
});

export function query(text, params) {
  return pool.query(text, params);
}

// Runs fn(client) inside BEGIN ... COMMIT. Any error rolls everything back,
// so a half-finished booking, enrolment or invoice is never saved.
export async function withTransaction(fn) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

// Lets a service work either inside a caller's transaction (client given)
// or open its own one.
export function inTransaction(client, fn) {
  return client ? fn(client) : withTransaction(fn);
}
