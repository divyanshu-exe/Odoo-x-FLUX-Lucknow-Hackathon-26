import { Link } from 'react-router-dom';
import Icon from '../../icons.jsx';

// The school's public home page, written for people learning to drive.
// Everything it promises is something the system really does.

const FEATURES = [
  {
    icon: 'calendarPlus',
    title: 'Book your own lessons',
    text: 'See only the times when an instructor and a car are both free. Book one lesson or the same slot every week.',
  },
  {
    icon: 'trend',
    title: 'Your skill passport',
    text: 'After each lesson your instructor rates the skills you practised from 1 to 4, so you always know what to work on next.',
  },
  {
    icon: 'quiz',
    title: 'LL practice tests',
    text: "15 questions, 30 seconds each, pass at 9: the same format as the Maharashtra learner's licence test.",
  },
  {
    icon: 'idCard',
    title: 'Licence dates tracked',
    text: "We follow your learner's licence: driving test from day 30, and reminders well before it expires.",
  },
  {
    icon: 'users',
    title: 'Parents in the loop',
    text: 'If you agree, share a read-only progress link with a parent. No phone numbers, no other learners.',
  },
  {
    icon: 'mapPin',
    title: 'Home pick-up',
    text: "Tick home pick-up when you book. The travel time is reserved in your instructor's day.",
  },
];

const COURSES = [
  {
    icon: 'wheel',
    name: 'Two-Wheeler',
    text: 'Scooter lessons from first balance to busy Pune junctions.',
    points: ['Scooter lessons', 'Skill ratings after each ride', 'LL practice tests'],
  },
  {
    icon: 'car',
    name: 'Car Learner',
    text: 'Dual-control car lessons from first gear to confident city driving.',
    points: ['Dual-control cars', 'Clutch, hill start and parking', 'Book and cancel online'],
  },
  {
    icon: 'idCard',
    name: 'Car + Licence',
    text: "Car lessons plus full licence support, from learner's licence to the driving test.",
    points: ['Everything in Car Learner', 'LL and driving test tracked', 'Test day in the car you practised in'],
    popular: true,
  },
  {
    icon: 'route',
    name: 'Refresher',
    text: 'Already licensed but out of practice? Pay per lesson and get your confidence back.',
    points: ['Pay per lesson', 'Choose your instructor', 'Morning, afternoon or evening'],
  },
];

const JOURNEY = [
  { title: 'Call, WhatsApp or walk in', text: 'Tell us what you want to learn. We call you back and suggest a time.' },
  { title: 'Trial lesson', text: 'Meet an instructor and try the car before you decide.' },
  { title: 'Enrol in minutes', text: 'Sign once on screen and your GST invoice is ready straight away.' },
  { title: 'Lessons and practice', text: 'Book your slots, follow your skill passport and practise for the LL test.' },
  { title: "Learner's licence", text: 'We record your LL. The driving test is allowed from day 30, before it expires.' },
  { title: 'Driving test', text: 'Test day in the car you practised in, with your instructor.' },
];

const FAQ = [
  {
    q: 'How do I get my student login?',
    a: 'When you enrol at the front desk, your mobile number and date of birth are saved. Open "Activate your account", confirm them and choose a username and password.',
  },
  {
    q: 'Can I choose my instructor?',
    a: 'Yes. Pick an instructor when you book and save them as your default. You can also ask for a woman instructor.',
  },
  {
    q: 'What if I need to cancel a lesson?',
    a: 'Cancel from the student app at least 3 hours before the start and the lesson is not counted. Later cancellations count as a used lesson.',
  },
  {
    q: 'Are early-morning lessons safe for beginners?',
    a: "Beginners are not booked before sunrise or after sunset. Slots are checked against the day's sunrise and sunset times in Pune.",
  },
  {
    q: 'When can I take the driving test?',
    a: "From day 30 after your learner's licence is issued, and before it expires six months later. After a failed test you can try again after 7 days.",
  },
  {
    q: 'Can I pay in parts?',
    a: 'Yes. Many learners pay part of the fee when they join and the rest later. You can see every invoice and pay by UPI from the student app, or by card or cash at the office.',
  },
];

// A hand-drawn underline under a few words, the way Odoo's own website marks
// the key words of a headline. Decorative: screen readers only get the text.
function Scribble({ children }) {
  return (
    <span className="scribble">
      {children}
      <svg viewBox="0 0 220 14" preserveAspectRatio="none" aria-hidden="true" focusable="false">
        <path d="M3 10.5C38 5.2 79 3.4 121 5.1c33 1.3 64 2.8 96-0.6" />
      </svg>
    </span>
  );
}

export default function LandingPage() {
  return (
    <>
      <section className="lp-hero" aria-labelledby="hero-title">
        <div className="lp-container lp-hero-grid">
          <div className="lp-hero-copy">
            <p className="lp-kicker">
              <Icon name="mapPin" size={16} /> Pune · lessons from 6 AM to 8 PM
            </p>
            <h1 id="hero-title">
              Learn to drive in Pune, from <Scribble>first gear</Scribble> to licence.
            </h1>
            <p className="lp-lead">
              Dual-control cars and scooters, patient instructors, and a student app that keeps your lessons, skills and
              licence dates in one place.
            </p>
            <div className="lp-cta">
              <Link to="/login" className="btn btn-primary btn-lg">
                Student login
              </Link>
              <Link to="/login?activate=1" className="btn btn-secondary btn-lg">
                Activate your account
              </Link>
            </div>
            <ul className="lp-points">
              <li><Icon name="check" size={18} /> Women instructors on request</li>
              <li><Icon name="check" size={18} /> Home pick-up</li>
              <li><Icon name="check" size={18} /> Licence support</li>
            </ul>
          </div>

          {/* A picture of the student app's home screen, not live data. */}
          <div className="lp-phone" aria-hidden="true">
            <div className="lp-phone-bar">
              <span className="brand-mark brand-mark-sm">L</span>
              <strong>FirstGear</strong>
              <span className="lp-phone-avatar">AK</span>
            </div>
            <div className="lp-phone-body">
              <p className="lp-phone-hello">Good morning, Aarav</p>
              <div className="lp-phone-card lp-phone-next">
                <span className="lp-phone-date"><small>Dec</small><b>28</b></span>
                <div>
                  <span className="lp-phone-label">Next lesson</span>
                  <strong>Tomorrow, 7:00 am</strong>
                  <span>with Rahul · Car 3</span>
                </div>
              </div>
              <div className="lp-phone-card">
                <span className="lp-phone-label">Course · 11 of 20 lessons</span>
                <span className="lp-phone-track"><i style={{ width: '55%' }} /><b style={{ width: '15%' }} /></span>
              </div>
              <div className="lp-phone-card">
                <span className="lp-phone-label">Skill passport</span>
                <PreviewSkill name="Clutch control" rating={4} />
                <PreviewSkill name="Hill start" rating={2} />
                <PreviewSkill name="Parking" rating={3} />
              </div>
              <div className="lp-phone-card lp-phone-row">
                <span>LL practice test</span>
                <strong>13 / 15</strong>
              </div>
            </div>
          </div>
        </div>
      </section>

      <section className="lp-facts" aria-label="Highlights">
        <div className="lp-container lp-facts-row">
          <div><strong>6 AM – 8 PM</strong><span>lesson hours, all week</span></div>
          <div><strong>Dual-control</strong><span>cars for beginners</span></div>
          <div><strong>No double booking</strong><span>your slot is yours</span></div>
          <div><strong>English · मराठी · हिंदी</strong><span>SMS reminders</span></div>
        </div>
      </section>

      <section className="lp-section" id="features" aria-labelledby="features-title">
        <div className="lp-container lp-split">
          <header className="lp-head">
            <h2 id="features-title">What the student app does</h2>
            <p>Once you enrol, sign in to book lessons, follow your progress and prepare for your tests.</p>
            <Link to="/login?activate=1" className="link-action">Activate your account <Icon name="arrowRight" size={16} /></Link>
          </header>
          <ul className="lp-features">
            {FEATURES.map((f) => (
              <li key={f.title}>
                <Icon name={f.icon} size={22} />
                <div>
                  <h3>{f.title}</h3>
                  <p>{f.text}</p>
                </div>
              </li>
            ))}
          </ul>
        </div>
      </section>

      <section className="lp-section lp-warm" id="courses" aria-labelledby="courses-title">
        <div className="lp-container">
          <header className="lp-head lp-head-row">
            <h2 id="courses-title">Courses</h2>
            <p>Ask the front desk for current fees. Every payment gets a GST invoice, and you can pay in parts.</p>
          </header>
          <div className="lp-courses">
            {COURSES.map((c) => (
              <article key={c.name} className={`lp-course${c.popular ? ' is-popular' : ''}`}>
                <div className="lp-course-top">
                  <Icon name={c.icon} size={24} />
                  {c.popular && <span className="badge badge-info">Most chosen</span>}
                </div>
                <h3>{c.name}</h3>
                <p>{c.text}</p>
                <ul>
                  {c.points.map((pt) => (
                    <li key={pt}><Icon name="check" size={16} /> {pt}</li>
                  ))}
                </ul>
              </article>
            ))}
          </div>
        </div>
      </section>

      <section className="lp-section" id="journey" aria-labelledby="journey-title">
        <div className="lp-container">
          <header className="lp-head lp-head-row">
            <h2 id="journey-title">From the first call to your licence</h2>
          </header>
          <ol className="lp-steps">
            {JOURNEY.map((s, i) => (
              <li key={s.title}>
                <span className="lp-step-num">{i + 1}</span>
                <h3>{s.title}</h3>
                <p>{s.text}</p>
              </li>
            ))}
          </ol>
        </div>
      </section>

      <section className="lp-section lp-warm" id="faq" aria-labelledby="faq-title">
        <div className="lp-container lp-split">
          <header className="lp-head">
            <h2 id="faq-title">Questions learners ask us</h2>
            <p>Anything else? Ask at the front desk, or on WhatsApp after your first call.</p>
          </header>
          <div className="lp-faq">
            {FAQ.map((f) => (
              <details key={f.q}>
                <summary>
                  {f.q}
                  <Icon name="chevronDown" size={18} />
                </summary>
                <p>{f.a}</p>
              </details>
            ))}
          </div>
        </div>
      </section>

      <section className="lp-band" aria-labelledby="cta-title">
        <div className="lp-container lp-band-row">
          <div>
            <h2 id="cta-title">Already enrolled?</h2>
            <p>Activate your student account in a minute with your mobile number and date of birth.</p>
          </div>
          <div className="row">
            <Link to="/login?activate=1" className="btn btn-lg lp-band-primary">Activate account</Link>
            <Link to="/login" className="btn btn-lg lp-band-secondary">Student login</Link>
          </div>
        </div>
      </section>
    </>
  );
}

function PreviewSkill({ name, rating }) {
  return (
    <span className="lp-phone-skill">
      <span>{name}</span>
      <span className="lp-phone-meter">
        {[1, 2, 3, 4].map((n) => <i key={n} className={rating >= n ? 'on' : undefined} />)}
      </span>
    </span>
  );
}
