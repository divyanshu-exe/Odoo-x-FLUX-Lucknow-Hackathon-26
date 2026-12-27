import { query, withTransaction } from '../../db.js';
import { badRequest, notFound } from '../../errors.js';
import { queueMessage } from '../../notify.js';
import { paginateArray, queryPaginated } from '../../pagination.js';
import { getSchool } from '../../settings.js';
import { addDays, istDateTime, todayIST } from '../../time.js';
import { freeResource } from '../scheduling/service.js';

const TODAY_IST = `(now() AT TIME ZONE 'Asia/Kolkata')::date`;
const BLOCKING_PAPERS = ['INSURANCE', 'PUC']; // illegal to drive without these

export async function overview({ kind = null, paperStatus = null, blockedOnly = false, q = null, page, pageSize } = {}) {
  const search = q?.trim() || null;
  const { rows } = await query(
    `SELECT v.id, v.code, v.reg_no, v.kind, v.odometer_km,
            COALESCE(json_agg(json_build_object('kind', d.kind, 'number', d.number, 'validTill', d.valid_till,
                                                'daysLeft', d.valid_till - ${TODAY_IST}) ORDER BY d.kind)
                     FILTER (WHERE d.id IS NOT NULL), '[]') AS documents,
            (SELECT json_build_object('passed', c.passed, 'at', c.checked_at) FROM daily_check c
             WHERE c.vehicle_id = v.id ORDER BY c.checked_at DESC LIMIT 1) AS last_check,
            (SELECT count(*) FROM incident i WHERE i.vehicle_id = v.id AND i.status = 'OPEN')::int AS open_incidents,
            (SELECT count(*) FROM incident i WHERE i.vehicle_id = v.id AND i.reported_at > now() - INTERVAL '90 days')::int AS incidents_90d,
            (SELECT h.reason FROM resource_hold h JOIN resource r ON r.id = h.resource_id
             WHERE r.kind = 'VEHICLE' AND r.ref_id = v.id AND h.lesson_id IS NULL AND h.slot @> now() LIMIT 1) AS blocked_reason,
            (SELECT json_build_object('dueKm', s.next_due_km, 'dueOn', s.next_due_on) FROM vehicle_service s
             WHERE s.vehicle_id = v.id ORDER BY s.done_on DESC LIMIT 1) AS next_service,
            fuel.km_per_litre, fuel.km_90d
     FROM vehicle v
     LEFT JOIN vehicle_document d ON d.vehicle_id = v.id
     LEFT JOIN LATERAL (
       -- full-tank method: distance between first and last fill / litres added after the first fill
       SELECT round(((max(f.odometer_km) - min(f.odometer_km))
                     / NULLIF(sum(f.litres) - (array_agg(f.litres ORDER BY f.filled_at))[1], 0))::numeric, 1) AS km_per_litre,
              (max(f.odometer_km) - min(f.odometer_km))::int AS km_90d
       FROM fuel_log f WHERE f.vehicle_id = v.id AND f.filled_at > now() - INTERVAL '90 days'
     ) fuel ON true
     WHERE v.active
       AND ($1::text IS NULL OR v.kind = $1)
       AND ($2::text IS NULL OR v.code ILIKE '%' || $2 || '%' OR v.reg_no ILIKE '%' || $2 || '%')
     GROUP BY v.id, fuel.km_per_litre, fuel.km_90d
     ORDER BY v.kind, v.id`,
    [kind, search]
  );
  const serviceDueBy = addDays(todayIST(), 14);
  let vehicles = rows.map((v) => ({
    ...v,
    documents: v.documents.map((d) => ({ ...d, status: d.daysLeft < 0 ? 'EXPIRED' : d.daysLeft <= 30 ? 'DUE_SOON' : 'OK' })),
    serviceDue: v.next_service ? v.next_service.dueKm - v.odometer_km <= 500 || v.next_service.dueOn <= serviceDueBy : false,
    // breakdowns per 1,000 km over the last 90 days: shows which cars keep failing
    breakdownsPer1000Km: v.km_90d > 0 ? Number(((v.incidents_90d * 1000) / v.km_90d).toFixed(2)) : null,
  }));
  if (paperStatus) {
    vehicles = vehicles.filter((v) => v.documents.some((d) => d.status === paperStatus));
  }
  if (blockedOnly) {
    vehicles = vehicles.filter((v) => Boolean(v.blocked_reason));
  }
  return paginateArray(vehicles, page, pageSize ?? 12);
}

// Breakdown or won't start: record it, move the vehicle's lessons to other
// vehicles (same engine as sick instructors), block it, and alert the manager.
export async function reportIncident(vehicleId, { kind, notes, includeTomorrow = false }, client = null) {
  const run = async (db) => {
    const { rows: v } = await db.query('SELECT id, code FROM vehicle WHERE id = $1', [vehicleId]);
    if (!v.length) throw notFound('Vehicle');
    const { rows } = await db.query('INSERT INTO incident (vehicle_id, kind, notes) VALUES ($1, $2, $3) RETURNING *', [vehicleId, kind, notes ?? null]);
    const incident = rows[0];

    const from = new Date();
    const to = istDateTime(includeTomorrow ? addDays(todayIST(), 1) : todayIST(), '20:00');
    const result = from < to
      ? await freeResource({ kind: 'VEHICLE', refId: vehicleId, from, to, reason: 'BREAKDOWN', note: `${kind} ${notes ?? ''}`.trim() }, db)
      : { moved: [], cancelled: [] };
    await db.query('UPDATE incident SET lessons_moved = $2, lessons_cancelled = $3 WHERE id = $1', [incident.id, result.moved.length, result.cancelled.length]);

    const school = await getSchool();
    const what = kind === 'WONT_START' ? "won't start" : kind === 'BREAKDOWN' ? 'has broken down' : `reported: ${kind.toLowerCase()}`;
    await queueMessage(db, {
      phone: school.managerPhone,
      template: 'breakdown_alert',
      body: `FirstGear ALERT: ${v[0].code} ${what}. ${result.moved.length} lesson(s) moved, ${result.cancelled.length} cancelled. ${notes ?? ''}`.trim(),
    });
    return { incident, vehicle: v[0].code, ...result };
  };
  return client ? run(client) : withTransaction(run);
}

export async function dailyCheck(vehicleId, input) {
  return withTransaction(async (db) => {
    const { rows } = await db.query(
      `INSERT INTO daily_check (vehicle_id, instructor_id, starts_ok, dual_brake_ok, lights_ok, tyres_ok, notes)
       VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING *`,
      [vehicleId, input.instructorId ?? null, input.startsOk, input.dualBrakeOk, input.lightsOk, input.tyresOk, input.notes ?? null]
    );
    const check = rows[0];
    if (check.passed) return { check, incident: null, moved: [], cancelled: [] };
    const problems = [
      !input.startsOk && "won't start",
      !input.dualBrakeOk && 'dual-control brake fault',
      !input.lightsOk && 'lights/indicators',
      !input.tyresOk && 'tyres',
    ].filter(Boolean).join(', ');
    const result = await reportIncident(
      vehicleId,
      { kind: input.startsOk ? 'BREAKDOWN' : 'WONT_START', notes: `Daily check failed: ${problems}. ${input.notes ?? ''}`.trim(), includeTomorrow: input.includeTomorrow },
      db
    );
    return { check, ...result };
  });
}

// Fixed: the vehicle is bookable again from now.
export async function resolveIncident(incidentId, { costPaise }) {
  return withTransaction(async (db) => {
    const { rows } = await db.query(
      `UPDATE incident SET status = 'RESOLVED', resolved_at = now(), cost_paise = $2 WHERE id = $1 AND status = 'OPEN' RETURNING *`,
      [incidentId, costPaise]
    );
    if (!rows.length) throw badRequest('Incident not found or already resolved.');
    await releaseHolds(db, rows[0].vehicle_id, 'BREAKDOWN');
    return rows[0];
  });
}

async function releaseHolds(db, vehicleId, reason) {
  const params = [vehicleId, reason];
  await db.query(
    `DELETE FROM resource_hold h USING resource r
     WHERE r.id = h.resource_id AND r.kind = 'VEHICLE' AND r.ref_id = $1 AND h.reason = $2 AND lower(h.slot) >= now()`,
    params
  );
  await db.query(
    `UPDATE resource_hold h SET slot = tstzrange(lower(h.slot), now())
     FROM resource r
     WHERE r.id = h.resource_id AND r.kind = 'VEHICLE' AND r.ref_id = $1 AND h.reason = $2 AND h.slot @> now()`,
    params
  );
}

export async function listIncidents({ status = null, kind = null, vehicleId = null, page, pageSize } = {}) {
  return queryPaginated({
    selectSql: 'SELECT i.*, v.code AS vehicle_code',
    fromWhereSql: `FROM incident i
                   JOIN vehicle v ON v.id = i.vehicle_id
                   WHERE ($1::text IS NULL OR i.status = $1)
                     AND ($2::text IS NULL OR i.kind = $2)
                     AND ($3::bigint IS NULL OR i.vehicle_id = $3)`,
    orderSql: "ORDER BY i.status = 'OPEN' DESC, i.reported_at DESC",
    params: [status, kind, vehicleId],
    page,
    pageSize: pageSize ?? 15,
  });
}

// Insurance and PUC: an expired paper blocks the vehicle (its lessons move to
// other vehicles); renewing it releases the block. Checks one vehicle when
// vehicleId is given (after editing its papers), otherwise the whole fleet.
export async function enforcePapers(vehicleId = null) {
  const { rows } = await query(
    `SELECT v.id,
            bool_or(d.kind = ANY ($1::text[]) AND d.valid_till < ${TODAY_IST}) AS expired,
            EXISTS (SELECT 1 FROM resource_hold h JOIN resource r ON r.id = h.resource_id
                    WHERE r.kind = 'VEHICLE' AND r.ref_id = v.id AND h.reason = 'PAPERS_EXPIRED' AND h.slot @> now()) AS blocked
     FROM vehicle v JOIN vehicle_document d ON d.vehicle_id = v.id
     WHERE $2::bigint IS NULL OR v.id = $2
     GROUP BY v.id`,
    [BLOCKING_PAPERS, vehicleId]
  );
  let changed = 0;
  for (const v of rows) {
    if (v.expired && !v.blocked) {
      await freeResource({ kind: 'VEHICLE', refId: v.id, from: new Date(), to: new Date(Date.now() + 30 * 86_400_000), reason: 'PAPERS_EXPIRED' });
      changed++;
    } else if (!v.expired && v.blocked) {
      await withTransaction((db) => releaseHolds(db, v.id, 'PAPERS_EXPIRED'));
      changed++;
    }
  }
  return changed;
}

export async function saveDocument(vehicleId, kind, { number, validTill }) {
  const { rows } = await query(
    `INSERT INTO vehicle_document (vehicle_id, kind, number, valid_till) VALUES ($1, $2, $3, $4)
     ON CONFLICT (vehicle_id, kind) DO UPDATE SET number = EXCLUDED.number, valid_till = EXCLUDED.valid_till, updated_at = now()
     RETURNING *`,
    [vehicleId, kind, number ?? null, validTill]
  );
  await enforcePapers(vehicleId);
  return rows[0];
}

export async function addFuel(vehicleId, { litres, amountPaise, odometerKm }) {
  return withTransaction(async (db) => {
    const { rows: last } = await db.query('SELECT max(odometer_km) AS km FROM fuel_log WHERE vehicle_id = $1', [vehicleId]);
    if (last[0].km != null && odometerKm < last[0].km) throw badRequest(`Odometer cannot go backwards (last fill was at ${last[0].km} km).`);
    const { rows } = await db.query(
      'INSERT INTO fuel_log (vehicle_id, litres, amount_paise, odometer_km) VALUES ($1, $2, $3, $4) RETURNING *',
      [vehicleId, litres, amountPaise, odometerKm]
    );
    await db.query('UPDATE vehicle SET odometer_km = greatest(odometer_km, $2) WHERE id = $1', [vehicleId, odometerKm]);
    return rows[0];
  });
}

export async function addService(vehicleId, input) {
  const { rows } = await query(
    `INSERT INTO vehicle_service (vehicle_id, done_on, odometer_km, work, cost_paise, next_due_km, next_due_on)
     VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING *`,
    [vehicleId, input.doneOn, input.odometerKm, input.work, input.costPaise, input.nextDueKm ?? null, input.nextDueOn ?? null]
  );
  return rows[0];
}

// Non-lesson trips (garage, fuel, test day). Scan the key tag, pick who drives.
export async function startTrip(vehicleId, { instructorId, purpose }) {
  const { rows: i } = await query('SELECT person_id FROM instructor WHERE id = $1', [instructorId]);
  if (!i.length) throw notFound('Instructor');
  const { rows } = await query(
    'INSERT INTO vehicle_usage (vehicle_id, driver_person_id, purpose) VALUES ($1, $2, $3) RETURNING *',
    [vehicleId, i[0].person_id, purpose]
  );
  return rows[0];
}

export async function endTrip(usageId) {
  const { rows } = await query('UPDATE vehicle_usage SET in_at = now() WHERE id = $1 AND in_at IS NULL RETURNING *', [usageId]);
  if (!rows.length) throw badRequest('Trip not found or already returned.');
  return rows[0];
}

export async function openTrips() {
  const { rows } = await query(
    `SELECT u.*, v.code AS vehicle_code, p.full_name AS driver_name FROM vehicle_usage u
     JOIN vehicle v ON v.id = u.vehicle_id JOIN person p ON p.id = u.driver_person_id
     WHERE u.in_at IS NULL ORDER BY u.out_at`
  );
  return rows;
}
