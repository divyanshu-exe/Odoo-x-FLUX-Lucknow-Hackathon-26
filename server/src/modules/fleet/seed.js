// Demo data: papers (a scooter's insurance runs out next week), services,
// 60 days of fuel, Car 7 breaking down again and again, trips and fines.
import { addDays, istDateTime, todayIST } from '../../time.js';

export const order = 40;

const PETROL_PAISE_PER_LITRE = 10500;

export async function seed(db) {
  const today = todayIST();
  const { rows: vehicles } = await db.query('SELECT id, code, kind, odometer_km FROM vehicle ORDER BY id');

  for (const [k, v] of vehicles.entries()) {
    const insuranceDays = { 'Scooter 2': 6, 'Car 5': 20 }[v.code] ?? 60 + ((k * 37) % 240);
    const pucDays = { 'Car 10': 12 }[v.code] ?? 30 + ((k * 23) % 150);
    await db.query(
      `INSERT INTO vehicle_document (vehicle_id, kind, number, valid_till) VALUES
         ($1, 'RC', $2, $3), ($1, 'INSURANCE', $4, $5), ($1, 'PUC', $6, $7)`,
      [v.id, `RC-${v.id}`, addDays(today, 3000), `POL${700000 + v.id}`, addDays(today, insuranceDays), `PUC${50000 + v.id}`, addDays(today, pucDays)]
    );

    // Fuel every 5 days for 60 days. Car 7 does fewer km per litre (it is unwell).
    const kmPerLitre = v.kind === 'SCOOTER' ? 45 : v.code === 'Car 7' ? 10 : 14;
    const kmPerFill = v.kind === 'SCOOTER' ? 150 : 380;
    let odometer = v.odometer_km - 12 * kmPerFill;
    for (let fill = 0; fill < 12; fill++) {
      odometer += kmPerFill;
      const litres = Math.round((kmPerFill / kmPerLitre) * 10) / 10;
      await db.query(
        `INSERT INTO fuel_log (vehicle_id, filled_at, litres, amount_paise, odometer_km) VALUES ($1, $2, $3, $4, $5)`,
        [v.id, istDateTime(addDays(today, -60 + fill * 5), '19:30'), litres, Math.round(litres * PETROL_PAISE_PER_LITRE), odometer]
      );
    }
    await db.query('UPDATE vehicle SET odometer_km = $2 WHERE id = $1', [v.id, odometer]);

    // Last service; Car 6 is due within 500 km.
    const serviceKm = v.code === 'Car 6' ? odometer - 4700 : odometer - 2000;
    await db.query(
      `INSERT INTO vehicle_service (vehicle_id, done_on, odometer_km, work, cost_paise, next_due_km, next_due_on)
       VALUES ($1, $2, $3, $4, $5, $6, $7)`,
      [v.id, addDays(today, -45), serviceKm, v.kind === 'CAR' ? 'Periodic service, oil and filters' : 'Periodic service',
       v.kind === 'CAR' ? 420000 : 120000, serviceKm + 5000, addDays(today, 135)]
    );
  }

  const byCode = Object.fromEntries(vehicles.map((v) => [v.code, v.id]));
  const incidents = [
    ['Car 7', 'WONT_START', 'Battery dead', 80, 350000],
    ['Car 7', 'BREAKDOWN', 'Clutch cable snapped', 55, 180000],
    ['Car 7', 'WONT_START', 'Starter motor', 30, 650000],
    ['Car 7', 'BREAKDOWN', 'Overheating', 12, 220000],
    ['Car 2', 'DAMAGE', 'Mirror broken while parking', 40, 150000],
    ['Scooter 4', 'BREAKDOWN', 'Puncture', 20, 15000],
  ];
  for (const [code, kind, notes, daysAgo, cost] of incidents) {
    await db.query(
      `INSERT INTO incident (vehicle_id, kind, notes, reported_at, status, resolved_at, cost_paise)
       VALUES ($1, $2, $3, $4, 'RESOLVED', $5, $6)`,
      [byCode[code], kind, notes, istDateTime(addDays(today, -daysAgo), '06:20'), istDateTime(addDays(today, -daysAgo), '14:00'), cost]
    );
  }

  // Rahul took Car 5 to the garage 5 days ago; a camera fined the car on the way.
  const { rows: rahul } = await db.query(`SELECT person_id FROM instructor i JOIN person p ON p.id = i.person_id WHERE p.full_name = 'Rahul Deshmukh'`);
  const { rows: trip } = await db.query(
    `INSERT INTO vehicle_usage (vehicle_id, driver_person_id, purpose, out_at, in_at) VALUES ($1, $2, 'GARAGE', $3, $4) RETURNING id`,
    [byCode['Car 5'], rahul[0].person_id, istDateTime(addDays(today, -5), '13:05'), istDateTime(addDays(today, -5), '14:40')]
  );
  await db.query(
    `INSERT INTO traffic_fine (challan_no, vehicle_id, offence_at, offence, amount_paise, source, matched_usage_id, responsible_person_id, status)
     VALUES ('MH21122600001', $1, $2, 'Signal jumping', 50000, 'MANUAL', $3, $4, 'ASSIGNED')`,
    [byCode['Car 5'], istDateTime(addDays(today, -5), '13:40'), trip[0].id, rahul[0].person_id]
  );
  // Car 8 was caught at 10:10 PM with no lesson and no logged trip.
  await db.query(
    `INSERT INTO traffic_fine (challan_no, vehicle_id, offence_at, offence, amount_paise, source, status)
     VALUES ('MH21122600002', $1, $2, 'Over-speeding', 100000, 'MANUAL', 'UNMATCHED')`,
    [byCode['Car 8'], istDateTime(addDays(today, -3), '22:10')]
  );
}
