import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { api } from '../../api.js';
import { useAuth } from '../../auth.jsx';
import { label } from '../../format.js';
import { Alert, Badge, Button, Card, ErrorBox, Page, ProgressBar, ProgressRing, useSubmit } from '../../ui.jsx';
import LearnerPicker from './LearnerPicker.jsx';
import './progress.css';

// Same format as the Maharashtra LL test: 15 questions, 30 seconds each, pass at 9.
export default function MockTestPage() {
  const { user } = useAuth();
  const isLearner = user.role === 'LEARNER' && Boolean(user.learnerId);
  const [learnerId, setLearnerId] = useState(() => (isLearner ? user.learnerId : null));
  const [test, setTest] = useState(null);
  const [index, setIndex] = useState(0);
  const [answers, setAnswers] = useState([]);
  const [result, setResult] = useState(null);
  const answersRef = useRef([]);

  const start = useSubmit(async () => {
    const t = await api.post('/mock-tests', { learnerId });
    answersRef.current = [];
    setAnswers([]);
    setResult(null);
    setIndex(0);
    setTest(t);
  });
  const submit = useSubmit(async (final) => {
    setResult(await api.post(`/mock-tests/${test.attemptId}/submit`, { answers: final }));
  });

  // An unanswered question (time ran out) is sent as chosenIdx null.
  function answer(chosenIdx) {
    // One answer per question, even if a tap lands just as the time runs out.
    if (answersRef.current.length !== index) return;
    const q = test.questions[index];
    answersRef.current = [...answersRef.current, { questionId: q.id, chosenIdx }];
    setAnswers(answersRef.current);
    if (index + 1 < test.questions.length) {
      setIndex(index + 1);
    } else {
      submit.submit(answersRef.current);
    }
  }

  return (
    <Page title="LL practice test" subtitle="15 questions, 30 seconds each, 9 correct to pass: the same format as the real test.">
      {!test || result ? (
        <Card title={result ? 'Ready for another round?' : 'Before you start'}>
          <div className="test-rules">
            <div><strong>15</strong><span>questions on signs, rules, safety and documents</span></div>
            <div><strong>30 s</strong><span>per question; unanswered counts as wrong</span></div>
            <div><strong>9</strong><span>correct answers to pass</span></div>
          </div>
          {!isLearner && <LearnerPicker value={learnerId} onChange={setLearnerId} />}
          <ErrorBox error={start.error} />
          <div><Button className="btn-lg" disabled={!learnerId} busy={start.busy} onClick={() => start.submit()}>{result ? 'Try again' : 'Start test'}</Button></div>
        </Card>
      ) : (
        <Card
          title={`Question ${index + 1} of ${test.questions.length}`}
          actions={<Countdown key={index} seconds={test.secondsPerQuestion} paused={submit.busy} onExpire={() => answer(null)} />}
        >
          <ProgressBar value={index} max={test.questions.length} label={`Question ${index + 1} of ${test.questions.length}`} />
          <Badge>{label(test.questions[index].category)}</Badge>
          <p className="question">{test.questions[index].text}</p>
          <div className="options">
            {test.questions[index].options.map((o, i) => (
              <button key={i} type="button" className="option" onClick={() => answer(i)} disabled={submit.busy}>
                <span className="option-key" aria-hidden="true">{'ABCD'[i] ?? i + 1}</span>
                <span>{o}</span>
              </button>
            ))}
          </div>
          <p className="muted small">Answered {answers.length} so far.</p>
        </Card>
      )}
      {result && (
        <Card title={`Score ${result.score} / 15`}>
          <div className="score-ring-wrap">
            <ProgressRing value={result.score} max={result.review.length || 15} label={`Score ${result.score} out of ${result.review.length || 15}`}>
              <strong>{result.score}</strong>
              <small>of {result.review.length || 15}</small>
            </ProgressRing>
            <Alert tone={result.passed ? 'success' : 'danger'}>
              {result.passed ? 'Pass! ' : 'Not yet. '}You need {result.passMark} correct to pass.{result.timedOut ? ' (Time ran out.)' : ''}
            </Alert>
          </div>
          {result.review.map((r) => (
            <div key={r.questionId} className="review-item">
              <span><Badge tone={r.correct ? 'success' : 'danger'}>{r.correct ? 'Correct' : 'Wrong'}</Badge> {r.text}</span>
              {!r.correct && <span className="muted small">Answer: {r.options[r.answerIdx]}</span>}
            </div>
          ))}
        </Card>
      )}
    </Page>
  );
}

// The seconds left for one question. It owns the one-second tick, so the
// question and its answer buttons are not re-rendered every second. Keyed by
// question, so each question starts its own full time. Counts down to a fixed
// deadline, so a slow phone or a busy tab never stretches the 30 seconds.
function Countdown({ seconds, paused, onExpire }) {
  const [left, setLeft] = useState(seconds);
  const deadline = useRef(Date.now() + seconds * 1000);
  const expire = useRef(onExpire);
  useLayoutEffect(() => {
    expire.current = onExpire;
  });

  useEffect(() => {
    if (paused) return undefined;
    if (left <= 0) {
      expire.current();
      return undefined;
    }
    // Wake up when the shown number should drop, not just "in a second". Always
    // drop by at least one, so a timer that fires a millisecond early cannot stall.
    const untilNext = deadline.current - Date.now() - (left - 1) * 1000;
    const t = setTimeout(() => {
      const remaining = Math.ceil((deadline.current - Date.now()) / 1000);
      setLeft(Math.max(0, Math.min(left - 1, remaining)));
    }, Math.max(0, untilNext));
    return () => clearTimeout(t);
  }, [left, paused]);

  return (
    <span className={`timer${left <= 10 ? ' low' : ''}`} role="timer" aria-live="off" aria-label={`${left} seconds left`}>
      {left}s
    </span>
  );
}
