import { fmtDate, fmtTime } from '../../time.js';

// SMS texts for the timetable. Reminders go out in the learner's language.
export function reminderText(lang, l) {
  const t = fmtTime(l.starts_at);
  const pickup = l.pickup;
  if (lang === 'mr') {
    return `फर्स्टगियर: उद्या ${t} वाजता ${l.instructor_name} यांच्यासोबत धडा, ${l.vehicle_code}.${pickup ? ' घरून पिकअप.' : ''} बदल करायचा असल्यास ३ तास आधी कळवा.`;
  }
  if (lang === 'hi') {
    return `फर्स्टगियर: कल ${t} बजे ${l.instructor_name} जी के साथ लेसन, ${l.vehicle_code}।${pickup ? ' घर से पिकअप।' : ''} बदलना हो तो 3 घंटे पहले बताएं।`;
  }
  return `FirstGear: Lesson tomorrow ${t} with ${l.instructor_name}, ${l.vehicle_code}.${pickup ? ' Pick-up from home.' : ''} Changes are free until 3 hours before.`;
}

export const bookedText = (l) =>
  `FirstGear: Lesson booked for ${fmtDate(l.starts_at)} at ${fmtTime(l.starts_at)} with ${l.instructor_name}, ${l.vehicle_code}.`;

export const movedText = (l, what) =>
  `FirstGear: Sorry, a change to your ${fmtTime(l.starts_at)} lesson on ${fmtDate(l.starts_at)}: ${what}. Your lesson count is not affected.`;

export const cancelledBySchoolText = (l) =>
  `FirstGear: Sorry, we had to cancel your ${fmtTime(l.starts_at)} lesson on ${fmtDate(l.starts_at)}. It will not be counted. Please call us to pick a new time.`;
