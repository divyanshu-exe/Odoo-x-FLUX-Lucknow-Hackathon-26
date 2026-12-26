import { useEffect, useRef, useState } from 'react';
import { api } from '../../api.js';
import { useAuth } from '../../auth.jsx';
import { label } from '../../format.js';
import { Alert, Badge, Button, Card, ErrorBox, Page, useSubmit } from '../../ui.jsx';
import LearnerPicker from './LearnerPicker.jsx';

// Same format as the Maharashtra LL test: 15 questions, 30 seconds each, pass at 9.
export default function MockTestPage() {
  const { user } = useAuth();
  const isLearner = user.role === 'LEARNER' && Boolean(user.learnerId);
  const [learnerId, setLearnerId] = useState(() => (isLearner ? user.learnerId : null));
  const [test, setTest] = useState(null);
  const [index, setIndex] = useState(0);
  const [answers, setAnswers] = useState([]);
  const [left, setLeft] = useState(30);
  const [result, setResult] = useState(null);
  const answersRef = useRef([]);

  const start = useSubmit(async () => {
    const t = await api.post('/mock-tests', { learnerId });
    answersRef.current = [];
    setAnswers([]);
    setResult(null);
    setIndex(0);
    setLeft(t.secondsPerQuestion);
    setTest(t);
  });
  const submit = useSubmit(async (final) => {
    setResult(await api.post(`/mock-tests/${test.attemptId}/submit`, { answers: final }));
  });

  function answer(chosenIdx) {
    const q = test.questions[index];
    answersRef.current = [...answersRef.current, { questionId: q.id, chosenIdx }];
    setAnswers(answersRef.current);
    if (index + 1 < test.questions.length) {
      setIndex(index + 1);
      setLeft(test.secondsPerQuestion);
    } else {
      submit.submit(answersRef.current);
    }
  }

  // 30-second countdown per question; at zero the question counts as unanswered.
  useEffect(() => {
    if (!test || result || submit.busy) return undefined;
    if (left === 0) {
      answer(null);
      return undefined;
    }
    const t = setTimeout(() => setLeft((s) => s - 1), 1000);
    return () => clearTimeout(t);
  }, [left, test, result]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <Page title="LL practice test" subtitle="15 questions, 30 seconds each, 9 correct to pass: the same format as the real test.">
      {!test || result ? (
        <Card>
          {!isLearner && <LearnerPicker value={learnerId} onChange={setLearnerId} />}
          <ErrorBox error={start.error} />
          <div><Button disabled={!learnerId} busy={start.busy} onClick={() => start.submit()}>{result ? 'Try again' : 'Start test'}</Button></div>
        </Card>
      ) : (
        <Card title={`Question ${index + 1} of ${test.questions.length}`} actions={<span className={`timer ${left <= 10 ? 'low' : ''}`}>{left}s</span>}>
          <Badge>{label(test.questions[index].category)}</Badge>
          <p className="question">{test.questions[index].text}</p>
          <div className="options">
            {test.questions[index].options.map((o, i) => (
              <button key={i} type="button" className="option" onClick={() => answer(i)} disabled={submit.busy}>{o}</button>
            ))}
          </div>
          <p className="muted small">Answered {answers.length} so far.</p>
        </Card>
      )}
      {result && (
        <Card title={`Score ${result.score} / 15`}>
          <Alert tone={result.passed ? 'success' : 'danger'}>
            {result.passed ? 'Pass! ' : 'Not yet. '}You need {result.passMark} correct to pass.{result.timedOut ? ' (Time ran out.)' : ''}
          </Alert>
          {result.review.map((r) => (
            <div key={r.questionId} className="small" style={{ padding: '6px 0', borderBottom: '1px solid var(--border)' }}>
              <Badge tone={r.correct ? 'success' : 'danger'}>{r.correct ? 'Correct' : 'Wrong'}</Badge> {r.text}
              {!r.correct && <div className="muted">Answer: {r.options[r.answerIdx]}</div>}
            </div>
          ))}
        </Card>
      )}
    </Page>
  );
}
