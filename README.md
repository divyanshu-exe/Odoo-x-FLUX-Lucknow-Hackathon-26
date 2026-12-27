# FirstGear Driving School Management System

One platform for a busy Pune driving school: from the first nervous phone call to the day the learner drives away with a licence.

## What it does (mapped to the six scenes)

| Scene | Where |
|---|---|
| A nervous beginner calls | **Front desk → Enquiries / Enrol / Learners**: every channel in one list with follow-up timers, trial lesson, one-click enrolment with phone signature, fuzzy search, full history |
| The 7 AM rush | **Timetable**: 6 AM–8 PM Gantt board (by instructor or vehicle, pick-up travel, off-shift hours, darkness, live "now" line, zoom), self-booking of free slots, 3-hour late-cancel rule, 20-lesson countdown, extra lessons at ₹450, sick-instructor and garage reassignment, sunrise-aware slots, database-level no double booking |
| Clutch, brake and the hill start | **Learning → After the lesson / Learner progress / LL practice test**: 1–4 skill ratings, notes that survive instructor changes, parent link (with consent), 15-question 30-second mock test, readiness checks |
| From learner's licence to test day | **Learning → Licence timeline**: Gantt timeline of every learner's licence window (and a Kanban of every stage), 30-day / 6-month / 7-day rules enforced by a database trigger, test day reserves the car they practised in, fail and pass follow-ups |
| "Car 7 won't start!" | **Fleet → Vehicles / Traffic fines**: papers with expiry blocking, services, fuel km/l, daily check, breakdown moves lessons and alerts the manager, e-challan SMS matched to whoever was driving |
| The owner, end of month | **Business dashboard** (owner console): income per course and stream, cash/card/UPI, dues, cost per car, first-try pass rate, enquiry conversion, instructor pay, share link, CSV, print |

## Stack

- **Backend:** Node.js 20+, Express 5, PostgreSQL 16 (`pg`), zod validation. Own backend and local database, no BaaS.
- **Frontend:** React 18 + Vite, plain CSS design system in Odoo's colours (`web/src/styles.css`: plum `#714B67`, teal `#017E84`, Odoo's greys), inline SVG icons (`web/src/icons.jsx`), no UI library.
- **Live data:** Open-Meteo sunrise/sunset (free, no key), httpSMS webhooks for missed calls and challan SMS, Server-side outbox for SMS/WhatsApp.

## Run it

```bash
# 1. Database (Docker)
docker compose up -d
#    or native PostgreSQL 16:  CREATE USER firstgear WITH PASSWORD 'firstgear';
#                              CREATE DATABASE firstgear OWNER firstgear;

# 2. Install and load demo data
npm run setup
cp server/.env.example server/.env
#    then set TOKEN_SECRET in server/.env (the API refuses to start without one):
node -e "console.log(require('crypto').randomBytes(32).toString('base64url'))"
npm run db:reset          # drops everything, applies migrations, loads demo data

# 3. Start (two terminals)
npm run dev:server        # API on http://localhost:4000
npm run dev:web           # app on http://localhost:5173
```

`npm run db:reset` builds demo data relative to today (a busy tomorrow morning, a learner's licence about to expire, Car 7's history), so run it again before a demo. To keep existing data and only apply new migration files, run `npm run db:migrate`.

## Three front ends, one API

The React app shows a different site depending on who is signed in. All of them use the same module pages and the same API, and every page still checks the role's permissions.

| Who | Where they sign in | What they get |
|---|---|---|
| Visitors and future students | not signed in, `/` | Public website: courses, student app features, how it works, FAQ |
| Learners | `/login` (or *Activate account* with mobile + date of birth) | **Student portal**: home with next lesson, course countdown, skills, test readiness, fees; book lessons, progress, LL practice test, invoices |
| Instructors | `/staff/login` → Instructor | **Instructor app**: today's lessons, what still needs rating, shift and sunrise, tomorrow, vehicle alerts; rate lessons, timetable, learners, vehicles |
| Owner and front desk | `/staff/login` → Owner / Front desk | **Management console**: overview of today, this month's numbers (owner), everything that needs attention; all back-office pages |

Signing out sends learners to the website and staff back to the staff sign-in. Opening any signed-in page while signed out shows the sign-in form on that address and opens the page afterwards.

## How the code is organised

Each team member owns one module and never edits the others' files. The server loads every `server/src/modules/<name>/routes.js` automatically and the React app loads every `web/src/modules/<name>/index.jsx`, so Git merges do not conflict.

```
server/
  db/migrations/000_base.sql            shared: extensions, settings, SMS outbox
  db/migrations/010_scheduling.sql      A: people, vehicles, courses, lessons, resource_hold (EXCLUDE)
  db/migrations/020_enrolment_billing   B: enquiries, consent, signed forms, GST invoices, payments
  db/migrations/030_progress_licence    C: skills, ratings, question bank, mock tests, licence cases + guard trigger
  db/migrations/040_fleet_dashboard     D: vehicle papers, services, fuel, checks, incidents, trips, fines
  db/migrations/060_performance.sql     shared: lookup indexes, per-learner balance views
  db/migrations/070_sessions.sql        shared: sign-out and password changes end sessions
  test/security.test.js                 security regression tests (npm run test:security)
  src/modules/scheduling   A    src/modules/enrolment   B
  src/modules/progress     C    src/modules/fleet       D
web/src/modules/<same names>    the pages for each module (each page is its own lazy-loaded chunk)
web/src/gantt.jsx               shared Gantt chart used by the timetable and the licence timeline
web/src/clock.js                one shared minute clock for every "starts in 5 min" and "now" line
web/src/portals/                the four front ends; each portal is its own chunk
  routing.jsx                   mounts every module page in a portal, builds its menu from the role's permissions
  shared.jsx                    logo, account menu, greeting, sign-out
  public/                       website, student and staff sign-in, read-only link pages
  student/  instructor/  console/   layout, home page and styles of each portal
web/src/styles.css              design system; each portal only swaps the theme colours (.theme-*)
```

A page a module adds appears in every portal whose role has its permission: in the console under the module's title, and in the student and instructor account menus.

## Key design decisions

- **No double booking, enforced by PostgreSQL.** Every reservation (lesson, sick day, garage, breakdown) is a row in `resource_hold` with `EXCLUDE USING gist (resource_id WITH =, slot WITH &&)`. Two people booking the same instructor or car at the same moment cannot both succeed.
- **Licence rules in the database.** A trigger on `test_booking` refuses a driving test before day 30 of the learner's licence, after it expires, or within 7 days of a fail.
- **Money in paise**, GST 9% + 9% on school fees, government fees shown separately and not taxed, invoice numbers consecutive per financial year (`FG/26-27/000001`).
- **Outbox for messages.** SMS are queued in the same transaction as the booking and sent by a worker (httpSMS) or by one click on WhatsApp.
- **Validation in three layers:** React forms, zod on every API route, CHECK/UNIQUE/EXCLUDE constraints in PostgreSQL.

## Security

- **Sign-in tokens** are HMAC-signed with `TOKEN_SECRET`. The API refuses to start if it is missing, shorter than 32 characters or the example value. Signing out ends that session; changing or resetting a password ends every session of that account.
- **Brute force:** 8 wrong passwords lock that account for 15 minutes from the network they came from, so a guesser cannot lock the real user out elsewhere. On top of that come 100 failures per account per hour, and 50 per network per 15 minutes (accounts that already signed in from that network are not blocked). Activating a learner account allows 5 wrong dates of birth per phone number and network per hour. Unknown usernames take as long to reject as wrong passwords.
- **Who sees what:** every route checks the role's permissions; learners only reach their own records and instructors only their own lessons and trips.
- **Webhooks** (httpSMS) are off until `WEBHOOK_KEY` is set and must send it as `?key=` or an `X-Webhook-Key` header.
- **Headers:** a strict Content-Security-Policy on the web app, no framing, no referrer (share links carry their token), and `no-store` on API answers.
- **Tests:** `TEST_DATABASE_URL=postgres://… npm run test:security --prefix server` wipes and seeds that database, then checks all of the above. Never point it at the real database.

Before the app goes beyond a demo laptop: serve it over HTTPS, set `TRUST_PROXY` if a reverse proxy sits in front, and change the demo accounts' passwords (they are public in this repository and on the sign-in page).

## Contributors

- Prateek Singh
- Jishan Malik
- Mohit Gaur
- Divyanshu Gupta
