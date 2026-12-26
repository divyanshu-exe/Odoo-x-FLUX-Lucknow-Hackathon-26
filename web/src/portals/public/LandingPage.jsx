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
    a: 'Beginners are not booked before sunrise or after sunset. Slots are checked against the day\'s sunrise and sunset times in Pune.',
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

export default function LandingPage() {
  return (
    <>
      <section className="hero" aria-labelledby="hero-title">
        <div className="hero-inner">
          <div className="hero-copy">
            <p className="eyebrow">
              <Icon name="mapPin" size={16} /> Pune · Lessons from 6 AM to 8 PM
            </p>
            <h1 id="hero-title">
              Learn to drive with <span className="hero-highlight">confidence</span>.
            </h1>
            <p className="hero-lead">
              Dual-control cars and scooters, patient instructors, and a student app that keeps your lessons, skills and
              licence dates in one place.
            </p>
            <div className="hero-cta">
              <Link to="/login" className="btn btn-primary btn-lg">
                <Icon name="user" /> Student login
              </Link>
              <Link to="/login?activate=1" className="btn btn-ghost btn-lg">
                Activate your account
              </Link>
            </div>
            <ul className="hero-points">
              <li><Icon name="checkCircle" size={18} /> Women instructors on request</li>
              <li><Icon name="checkCircle" size={18} /> Home pick-up</li>
              <li><Icon name="checkCircle" size={18} /> Licence support</li>
            </ul>
          </div>

          {/* An illustration of the student app, not live data. */}
          <div className="hero-visual" aria-hidden="true">
            <div className="mock-phone">
              <div className="mock-top">
                <span className="brand-mark brand-mark-sm">L</span>
                <span>Good morning, Aarav</span>
              </div>
              <div className="mock-card mock-next">
                <span className="mock-label">Next lesson</span>
                <strong>Tomorrow, 7:00 am</strong>
                <span>with Rahul · Car 3</span>
              </div>
              <div className="mock-card">
                <span className="mock-label">Course</span>
                <div className="mock-bar"><i style={{ width: '55%' }} /><b style={{ width: '15%' }} /></div>
                <span>11 of 20 lessons · 3 booked</span>
              </div>
              <div className="mock-card">
                <span className="mock-label">Skills</span>
                <MockSkill name="Clutch control" rating={4} />
                <MockSkill name="Hill start" rating={2} />
                <MockSkill name="Parking" rating={3} />
              </div>
              <div className="mock-card mock-score">
                <Icon name="quiz" size={18} />
                <span>LL practice test</span>
                <strong>13 / 15</strong>
              </div>
            </div>
            <div className="hero-float hero-float-a">
              <Icon name="checkCircle" size={18} /> Lesson booked
            </div>
            <div className="hero-float hero-float-b">
              <Icon name="star" size={18} /> Hill start: 3/4
            </div>
          </div>
        </div>
        <div className="hero-road" aria-hidden="true" />
      </section>

      <section className="strip" aria-label="Highlights">
        <div className="strip-inner">
          <div><strong>6 AM – 8 PM</strong><span>lesson hours</span></div>
          <div><strong>Dual-control</strong><span>cars for beginners</span></div>
          <div><strong>No double booking</strong><span>your slot is yours</span></div>
          <div><strong>English · मराठी · हिंदी</strong><span>SMS reminders</span></div>
        </div>
      </section>

      <section className="site-section" id="features" aria-labelledby="features-title">
        <div className="site-section-inner">
          <header className="section-head">
            <p className="eyebrow">The student app</p>
            <h2 id="features-title">Everything you need, on your phone</h2>
            <p>Once you enrol, sign in to book lessons, follow your progress and prepare for your tests.</p>
          </header>
          <div className="feature-grid">
            {FEATURES.map((f) => (
              <article key={f.title} className="feature">
                <span className="feature-icon"><Icon name={f.icon} size={22} /></span>
                <h3>{f.title}</h3>
                <p>{f.text}</p>
              </article>
            ))}
          </div>
        </div>
      </section>

      <section className="site-section site-section-tint" id="courses" aria-labelledby="courses-title">
        <div className="site-section-inner">
          <header className="section-head">
            <p className="eyebrow">Courses</p>
            <h2 id="courses-title">Pick the course that fits you</h2>
            <p>Ask the front desk for current fees. GST invoices for every payment, and you can pay in parts.</p>
          </header>
          <div className="course-grid">
            {COURSES.map((c) => (
              <article key={c.name} className={`course-card${c.popular ? ' is-popular' : ''}`}>
                {c.popular && <span className="course-flag">Most chosen</span>}
                <span className="feature-icon"><Icon name={c.icon} size={22} /></span>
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

      <section className="site-section" id="journey" aria-labelledby="journey-title">
        <div className="site-section-inner">
          <header className="section-head">
            <p className="eyebrow">How it works</p>
            <h2 id="journey-title">From the first call to your licence</h2>
          </header>
          <ol className="journey">
            {JOURNEY.map((s, i) => (
              <li key={s.title}>
                <span className="journey-num">{i + 1}</span>
                <h3>{s.title}</h3>
                <p>{s.text}</p>
              </li>
            ))}
          </ol>
        </div>
      </section>

      <section className="site-section site-section-tint" id="faq" aria-labelledby="faq-title">
        <div className="site-section-inner faq-wrap">
          <header className="section-head">
            <p className="eyebrow">FAQ</p>
            <h2 id="faq-title">Questions learners ask us</h2>
          </header>
          <div className="faq">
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

      <section className="cta-band" aria-labelledby="cta-title">
        <div className="cta-inner">
          <div>
            <h2 id="cta-title">Already enrolled?</h2>
            <p>Activate your student account in a minute with your mobile number and date of birth.</p>
          </div>
          <div className="row">
            <Link to="/login?activate=1" className="btn btn-lg cta-primary">Activate account</Link>
            <Link to="/login" className="btn btn-lg cta-secondary">Student login</Link>
          </div>
        </div>
      </section>
    </>
  );
}

function MockSkill({ name, rating }) {
  return (
    <div className="mock-skill">
      <span>{name}</span>
      <span className="mock-meter">
        {[1, 2, 3, 4].map((n) => <i key={n} className={rating >= n ? 'on' : ''} />)}
      </span>
    </div>
  );
}
