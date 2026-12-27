import { query } from './db.js';
import { z } from './validate.js';

export const paginationFields = {
  page: z.coerce.number().int().min(1).optional(),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
};

/**
 * Runs a paginated SQL query using COUNT(*) OVER() so filtering + total count
 * execute in a single pass. If `page` is omitted, returns all rows up to the
 * query's default limit for backward compatibility with unpaginated callers.
 */
export async function queryPaginated({ selectSql, fromWhereSql, orderSql, countSql, params, page, pageSize = 20 }) {
  if (!page) {
    const { rows } = await query(`${selectSql} ${fromWhereSql} ${orderSql} LIMIT 200`, params);
    return rows;
  }

  const offset = (page - 1) * pageSize;
  const limitIdx = params.length + 1;
  const offsetIdx = params.length + 2;

  const { rows } = await query(
    `SELECT *, count(*) OVER()::int AS _total_count
     FROM (${selectSql} ${fromWhereSql} ${orderSql}) AS _paged
     LIMIT $${limitIdx} OFFSET $${offsetIdx}`,
    [...params, pageSize, offset]
  );

  let total = rows[0]?._total_count ?? 0;
  if (rows.length === 0 && page > 1) {
    const countQuery = countSql ?? `SELECT count(*)::int AS c ${fromWhereSql}`;
    const cRes = await query(countQuery, params);
    total = cRes.rows[0]?.c ?? 0;
  }

  const items = rows.map(({ _total_count, ...rest }) => rest);
  return {
    items,
    page,
    pageSize,
    total,
    totalPages: Math.max(1, Math.ceil(total / pageSize)),
  };
}

/** Paginates an already-computed in-memory array (used when rows are enriched/filtered in JS). */
export function paginateArray(list, page, pageSize = 20) {
  if (!page) return list;
  const total = list.length;
  const offset = (page - 1) * pageSize;
  return {
    items: list.slice(offset, offset + pageSize),
    page,
    pageSize,
    total,
    totalPages: Math.max(1, Math.ceil(total / pageSize)),
  };
}
