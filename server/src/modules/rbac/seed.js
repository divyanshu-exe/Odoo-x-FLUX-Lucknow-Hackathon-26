import { hashPassword } from './password.js';

export const order = 50;

export async function seed(db) {
  const instructorByName = async (name) => {
    const { rows } = await db.query(
      `SELECT i.id, p.phone FROM instructor i JOIN person p ON p.id = i.person_id WHERE p.full_name = $1 LIMIT 1`,
      [name]
    );
    return rows[0] ?? null;
  };
  const learnerByName = async (name) => {
    const { rows } = await db.query(
      `SELECT ln.id, p.phone FROM learner ln JOIN person p ON p.id = ln.person_id WHERE p.full_name = $1 LIMIT 1`,
      [name]
    );
    return rows[0] ?? null;
  };

  const sunita = await instructorByName('Sunita Patil');
  const rahul = await instructorByName('Rahul Deshmukh');
  const aarav = await learnerByName('Aarav Kulkarni');
  const meera = await learnerByName('Meera Iyer');

  const demoUsers = [
    {
      username: 'owner',
      fullName: 'Vikramaditya Deshpande (Owner)',
      phone: '9822000000',
      email: 'owner@firstgear.in',
      password: 'owner123',
      role: 'OWNER',
      instructorId: null,
      learnerId: null,
    },
    {
      username: 'staff',
      fullName: 'Kavita Kulkarni (Front Desk)',
      phone: '9822000001',
      email: 'desk@firstgear.in',
      password: 'staff123',
      role: 'STAFF',
      instructorId: null,
      learnerId: null,
    },
    {
      username: 'sunita',
      fullName: 'Sunita Patil',
      phone: sunita?.phone ?? null,
      email: 'sunita@firstgear.in',
      password: 'instructor123',
      role: 'INSTRUCTOR',
      instructorId: sunita?.id ?? null,
      learnerId: null,
    },
    {
      username: 'rahul',
      fullName: 'Rahul Deshmukh',
      phone: rahul?.phone ?? null,
      email: 'rahul@firstgear.in',
      password: 'instructor123',
      role: 'INSTRUCTOR',
      instructorId: rahul?.id ?? null,
      learnerId: null,
    },
    {
      username: 'aarav',
      fullName: 'Aarav Kulkarni',
      phone: aarav?.phone ?? null,
      email: 'aarav@firstgear.in',
      password: 'learner123',
      role: 'LEARNER',
      instructorId: null,
      learnerId: aarav?.id ?? null,
    },
    {
      username: 'meera',
      fullName: 'Meera Iyer',
      phone: meera?.phone ?? null,
      email: 'meera@firstgear.in',
      password: 'learner123',
      role: 'LEARNER',
      instructorId: null,
      learnerId: meera?.id ?? null,
    },
  ];

  for (const u of demoUsers) {
    await db.query(
      `INSERT INTO app_user (username, full_name, phone, email, password_hash, role, instructor_id, learner_id)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
       ON CONFLICT (username) DO NOTHING`,
      [u.username, u.fullName, u.phone, u.email, await hashPassword(u.password), u.role, u.instructorId, u.learnerId]
    );
  }
}
