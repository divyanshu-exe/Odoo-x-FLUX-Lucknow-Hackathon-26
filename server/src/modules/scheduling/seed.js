// Demo data for the timetable: 10 instructors, 12 dual-control cars, 6 scooters,
// the 4 courses, 16 learners with past lessons, and a busy morning tomorrow.
// All dates are relative to today, so the demo always looks current.
import { withTransaction } from '../../db.js';
import { addDays, istDateTime, todayIST } from '../../time.js';
import { refreshDaylight } from './daylight.js';
import { bookLesson, insertLessonWithHolds } from './service.js';

export const order = 10;

const SHIFTS = { M: [['06:00', '13:00']], E: [['13:00', '20:00']], B: [['06:00', '20:00']] };
const MORNING = ['06:30', '07:15', '08:00', '08:45', '09:30', '10:15', '11:00', '11:45'];
const EVENING = ['13:30', '14:15', '15:00', '15:45', '16:30', '17:15', '18:00', '18:45'];

// name, gender, vehicle kinds, shift (M 6-13, E 13-20, B 6-20), ₹ per hour
const INSTRUCTORS = [
  ['Sunita Patil', 'F', ['CAR', 'SCOOTER'], 'M', 300],
  ['Rahul Deshmukh', 'M', ['CAR'], 'M', 300],
  ['Priya Kulkarni', 'F', ['CAR'], 'E', 300],
  ['Amit Joshi', 'M', ['CAR', 'SCOOTER'], 'M', 280],
  ['Neha Shinde', 'F', ['CAR', 'SCOOTER'], 'E', 280],
  ['Vikram Pawar', 'M', ['CAR'], 'B', 320],
  ['Sneha Jadhav', 'F', ['CAR'], 'M', 300],
  ['Rohan Gaikwad', 'M', ['SCOOTER'], 'E', 250],
  ['Kiran More', 'M', ['CAR'], 'E', 300],
  ['Anjali Bhosale', 'F', ['CAR', 'SCOOTER'], 'B', 320],
];

// code, name, vehicle, price ₹, priced per lesson, lessons, minutes, extra lesson ₹, licence service
const COURSES = [
  ['TW', 'Two-Wheeler', 'SCOOTER', 3500, false, 10, 30, 450, false],
  ['CAR_L', 'Car Learner', 'CAR', 7500, false, 20, 45, 450, false],
  ['CAR_LIC', 'Car + Licence', 'CAR', 10500, false, 20, 45, 450, true],
  ['REFRESHER', 'Refresher', 'CAR', 700, true, 0, 60, 700, false],
];

const AREAS = {
  Kothrud: [18.5074, 73.8077], Baner: [18.559, 73.7868], 'Viman Nagar': [18.5679, 73.9143],
  Hadapsar: [18.5089, 73.926], Aundh: [18.558, 73.8075], Deccan: [18.5167, 73.8415],
  'Kalyani Nagar': [18.5463, 73.9033], Wakad: [18.5975, 73.77], Katraj: [18.4575, 73.8677],
  Shivajinagar: [18.5308, 73.8475],
};

// name, gender, age, course, lessons done, language, wants woman instructor, area, usual vehicle, usual instructor
const LEARNERS = [
  ['Aarav Kulkarni', 'M', 18, 'CAR_LIC', 11, 'en', false, 'Kothrud', 'Car 3', 'Rahul Deshmukh'],
  ['Meera Iyer', 'F', 24, 'CAR_L', 20, 'en', true, 'Baner', 'Car 5', 'Sneha Jadhav'],
  ['Rohit Sharma', 'M', 29, 'CAR_LIC', 16, 'hi', false, 'Viman Nagar', 'Car 2', 'Kiran More'],
  ['Sanika Deshpande', 'F', 19, 'TW', 3, 'mr', true, 'Deccan', 'Scooter 1', 'Neha Shinde'],
  ['Kabir Shaikh', 'M', 21, 'CAR_L', 2, 'hi', false, 'Hadapsar', 'Car 7', 'Amit Joshi'],
  ['Pooja Nair', 'F', 27, 'CAR_LIC', 19, 'en', true, 'Kalyani Nagar', 'Car 4', 'Priya Kulkarni'],
  ['Arjun Patil', 'M', 20, 'TW', 8, 'mr', false, 'Katraj', 'Scooter 2', 'Rohan Gaikwad'],
  ['Ishita Gupta', 'F', 23, 'CAR_L', 6, 'en', false, 'Aundh', 'Car 7', 'Vikram Pawar'],
  ['Nikhil Jadhav', 'M', 31, 'CAR_LIC', 20, 'mr', false, 'Wakad', 'Car 6', 'Kiran More'],
  ['Tanvi Kale', 'F', 22, 'CAR_L', 0, 'mr', true, 'Shivajinagar', 'Car 8', 'Sunita Patil'],
  ['Farhan Qureshi', 'M', 35, 'REFRESHER', 1, 'en', false, 'Kalyani Nagar', 'Car 10', 'Vikram Pawar'],
  ['Divya Rao', 'F', 26, 'CAR_LIC', 20, 'en', false, 'Baner', 'Car 1', 'Rahul Deshmukh'],
  ['Siddharth Mehta', 'M', 19, 'TW', 10, 'en', false, 'Kothrud', 'Scooter 3', 'Amit Joshi'],
  ['Ananya Joshi', 'F', 25, 'CAR_L', 9, 'en', true, 'Aundh', 'Car 11', 'Anjali Bhosale'],
  ['Yash Pawar', 'M', 20, 'CAR_LIC', 12, 'mr', false, 'Hadapsar', 'Car 12', 'Vikram Pawar'],
  ['Ritu Singh', 'F', 33, 'CAR_L', 4, 'hi', true, 'Viman Nagar', 'Car 9', 'Priya Kulkarni'],
];

// Today: learner, time, instructor, vehicle
const TODAY = [
  ['Ananya Joshi', '09:00', 'Anjali Bhosale', 'Car 11'], ['Kabir Shaikh', '11:00', 'Amit Joshi', 'Car 7'],
  ['Yash Pawar', '15:00', 'Vikram Pawar', 'Car 12'], ['Aarav Kulkarni', '17:15', 'Priya Kulkarni', 'Car 3'],
  ['Ishita Gupta', '18:30', 'Vikram Pawar', 'Car 7'],
];

// Tomorrow's 7 AM rush: learner, time, pick-up
const TOMORROW = [
  ['Aarav Kulkarni', '07:00', true], ['Kabir Shaikh', '07:00', true], ['Ishita Gupta', '07:15', false],
  ['Tanvi Kale', '07:30', true], ['Ananya Joshi', '06:45', false], ['Yash Pawar', '08:00', true],
  ['Sanika Deshpande', '08:00', false], ['Pooja Nair', '08:15', false], ['Rohit Sharma', '09:00', false],
  ['Arjun Patil', '09:30', true], ['Ritu Singh', '10:00', true], ['Farhan Qureshi', '09:00', false],
  ['Kabir Shaikh', '18:00', false], ['Ishita Gupta', '18:30', false],
];

function dobFor(age, daysSinceBirthday) {
  const d = new Date(`${addDays(todayIST(), -daysSinceBirthday)}T12:00:00+05:30`);
  d.setUTCFullYear(d.getUTCFullYear() - age);
  return d.toISOString().slice(0, 10);
}

async function insertPerson(db, name, phone, extra = {}) {
  const { rows } = await db.query(
    `INSERT INTO person (full_name, phone, gender, dob, preferred_lang, pickup_lat, pickup_lng, address)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING id`,
    [name, phone, extra.gender ?? null, extra.dob ?? null, extra.lang ?? 'en', extra.lat ?? null, extra.lng ?? null, extra.address ?? null]
  );
  return rows[0].id;
}

// Past lesson on the first free day/time combination (the EXCLUDE constraint tells us when a slot is taken).
async function insertPastLesson(lesson, dates, times) {
  for (const date of dates) {
    for (const time of times) {
      const startsAt = istDateTime(date, time);
      const endsAt = new Date(startsAt.getTime() + lesson.minutes * 60_000);
      try {
        return await withTransaction((tx) => insertLessonWithHolds(tx, { ...lesson, startsAt, endsAt, status: 'DONE' }));
      } catch (err) {
        if (err.code !== '23P01') throw err;
      }
    }
  }
  return null;
}

export async function seed(db) {
  const today = todayIST();
  await refreshDaylight().catch(() => console.log('  (no internet: sunrise data skipped)'));

  const instructorIds = {};
  for (const [i, [name, gender, kinds, shift, rupeesPerHour]] of INSTRUCTORS.entries()) {
    const personId = await insertPerson(db, name, `98220100${String(i + 1).padStart(2, '0')}`, { gender });
    const { rows } = await db.query(
      'INSERT INTO instructor (person_id, gender, vehicle_kinds, hourly_rate_paise) VALUES ($1, $2, $3, $4) RETURNING id',
      [personId, gender, kinds, rupeesPerHour * 100]
    );
    instructorIds[name] = { id: rows[0].id, shift };
    for (const [starts, ends] of SHIFTS[shift]) {
      await db.query('INSERT INTO instructor_shift (instructor_id, starts, ends) VALUES ($1, $2, $3)', [rows[0].id, starts, ends]);
    }
  }

  const vehicleIds = {};
  for (let n = 1; n <= 12; n++) {
    const { rows } = await db.query(
      `INSERT INTO vehicle (code, reg_no, kind, dual_control, odometer_km) VALUES ($1, $2, 'CAR', true, $3) RETURNING id`,
      [`Car ${n}`, `MH12AB${1000 + n}`, 18000 + n * 3100]
    );
    vehicleIds[`Car ${n}`] = rows[0].id;
  }
  for (let n = 1; n <= 6; n++) {
    const { rows } = await db.query(
      `INSERT INTO vehicle (code, reg_no, kind, odometer_km) VALUES ($1, $2, 'SCOOTER', $3) RETURNING id`,
      [`Scooter ${n}`, `MH12CD${2000 + n}`, 6000 + n * 900]
    );
    vehicleIds[`Scooter ${n}`] = rows[0].id;
  }

  const courses = {};
  for (const [code, name, kind, rupees, perLesson, lessons, minutes, extraRupees, licence] of COURSES) {
    const { rows } = await db.query(
      `INSERT INTO course (code, name, vehicle_kind, price_paise, priced_per_lesson, lessons_included, lesson_minutes,
                           extra_lesson_price_paise, includes_licence_service)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9) RETURNING *`,
      [code, name, kind, rupees * 100, perLesson, lessons, minutes, extraRupees * 100, licence]
    );
    courses[code] = rows[0];
  }

  const learnerIds = {};
  for (const [k, [name, gender, age, courseCode, done, lang, womanOnly, area, vehicle, instructor]] of LEARNERS.entries()) {
    const [lat, lng] = AREAS[area];
    const personId = await insertPerson(db, name, `97300200${String(k + 1).padStart(2, '0')}`, {
      gender, lang, lat, lng, address: `${area}, Pune`,
      dob: dobFor(age, name === 'Aarav Kulkarni' ? 5 : 100 + k * 7), // Aarav turned 18 five days ago
    });
    const { rows } = await db.query(
      'INSERT INTO learner (person_id, wants_woman_instructor, preferred_instructor_id) VALUES ($1, $2, $3) RETURNING id',
      [personId, womanOnly, instructorIds[instructor].id]
    );
    const learnerId = rows[0].id;
    learnerIds[name] = learnerId;
    const course = courses[courseCode];
    const enrolledDaysAgo = Math.max(3, done * 2 + 4);
    const { rows: enr } = await db.query(
      `INSERT INTO enrollment (learner_id, course_id, price_snapshot_paise, lessons_included, created_at)
       VALUES ($1, $2, $3, $4, now() - make_interval(days => $5::int)) RETURNING id`,
      [learnerId, course.id, course.price_paise, course.lessons_included, enrolledDaysAgo]
    );

    // Past lessons every other day, at the learner's usual time where possible.
    const times = instructorIds[instructor].shift === 'E' ? EVENING : MORNING;
    const rotated = [...times.slice(k % times.length), ...times.slice(0, k % times.length)];
    for (let j = 0; j < done; j++) {
      const day = addDays(today, -2 * (done - j));
      await insertPastLesson(
        {
          enrollmentId: enr[0].id, learnerId, instructorId: instructorIds[instructor].id, vehicleId: vehicleIds[vehicle],
          kind: course.priced_per_lesson ? 'REFRESHER' : 'PRACTICAL', minutes: course.lesson_minutes,
          pricePaise: course.priced_per_lesson ? course.price_paise : 0,
        },
        [day, addDays(day, -1)],
        rotated
      );
    }
  }

  // Car 9 is at the garage all day tomorrow (scene: "a car is at the garage").
  const tomorrow = addDays(today, 1);
  await db.query(
    `INSERT INTO resource_hold (resource_id, slot, reason, note)
     SELECT id, tstzrange($2, $3), 'GARAGE', 'Clutch plate replacement' FROM resource WHERE kind = 'VEHICLE' AND ref_id = $1`,
    [vehicleIds['Car 9'], istDateTime(tomorrow, '06:00'), istDateTime(tomorrow, '20:00')]
  );

  // Today: lessons still waiting for the instructor's rating. Aarav's usual
  // instructor (Rahul) is on the morning shift, so Priya covers his 5:15 PM lesson.
  for (const [name, time, instructor, vehicle] of TODAY) {
    const learnerId = learnerIds[name];
    const { rows: e } = await db.query(`SELECT id FROM enrollment WHERE learner_id = $1 AND status = 'ACTIVE'`, [learnerId]);
    const startsAt = istDateTime(today, time);
    await withTransaction((tx) =>
      insertLessonWithHolds(tx, {
        enrollmentId: e[0].id, learnerId, instructorId: instructorIds[instructor].id, vehicleId: vehicleIds[vehicle],
        kind: 'PRACTICAL', startsAt, endsAt: new Date(startsAt.getTime() + 45 * 60_000),
      })
    ).catch((err) => console.log(`  skipped today ${name}: ${err.message}`));
  }

  // Tomorrow's 7 AM rush, booked through the real booking logic.
  for (const [name, time, pickup] of TOMORROW) {
    try {
      await bookLesson({ learnerId: learnerIds[name], startsAt: istDateTime(tomorrow, time).toISOString(), pickup, allowDark: true });
    } catch (err) {
      console.log(`  skipped ${name} ${time}: ${err.message}`);
    }
  }
}
