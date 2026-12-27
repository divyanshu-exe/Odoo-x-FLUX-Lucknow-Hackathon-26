import { useState } from 'react';
import { api } from '../../api.js';
import { useAuth } from '../../auth.jsx';
import { dateTime, label } from '../../format.js';
import { Alert, Badge, Button, Card, Empty, Loading, Page, Pagination, useAsync } from '../../ui.jsx';
import LearnerPicker from './LearnerPicker.jsx';
import ProgressView from './ProgressView.jsx';

export default function ProgressPage() {
  const { user } = useAuth();
  const isLearner = user.role === 'LEARNER' && Boolean(user.learnerId);
  const [learnerId, setLearnerId] = useState(() => (isLearner ? user.learnerId : null));
  return (
    <Page
      title={isLearner ? 'My progress' : 'Learner progress'}
      subtitle={
        isLearner
          ? 'Your skill passport: every instructor rates the skills you practise, 1 to 4. Share it with a parent if you like.'
          : 'The skill passport survives instructor changes. Parents can see it if the learner agrees.'
      }
    >
      {!isLearner && <Card><LearnerPicker value={learnerId} onChange={setLearnerId} /></Card>}
      {learnerId ? <Detail key={learnerId} learnerId={learnerId} /> : <Empty>Choose a learner.</Empty>}
    </Page>
  );
}

function Detail({ learnerId }) {
  const progress = useAsync((signal) => api.get(`/learners/${learnerId}/progress`, undefined, { signal }), [learnerId]);
  const [link, setLink] = useState(null);
  const [notesPage, setNotesPage] = useState(1);
  async function share() {
    try {
      const r = await api.post(`/learners/${learnerId}/parent-link`);
      setLink({ url: `${window.location.origin}${r.path}`, days: r.expiresInDays });
    } catch (err) {
      setLink({ error: err.message });
    }
  }
  return (
    <Loading state={progress}>
      {(p) => (
        <>
          <ProgressView skills={p.skills} nextFocus={p.nextFocus} balance={p.balance} nextLesson={p.nextLesson} licence={p.licence} />
          <div className="grid grid-2">
            <Card title="Ready for the tests?">
              <p>
                Learner's licence (online test):{' '}
                {p.readiness.ll.ready ? <Badge tone="success">Ready</Badge> : <Badge tone="warn">Not yet</Badge>}
                <span className="muted small"> last practice scores: {p.readiness.ll.lastScores.join(', ') || 'none'} / 15 (need 12+ three times)</span>
              </p>
              {p.readiness.ll.topics.length > 0 && (
                <div className="row">
                  {p.readiness.ll.topics.map((t) => (
                    <Badge key={t.category} tone={t.percent >= 60 ? 'success' : 'danger'}>{label(t.category)} {t.percent}%</Badge>
                  ))}
                </div>
              )}
              <p>
                Driving test: {p.readiness.dl.ready ? <Badge tone="success">Ready</Badge> : <Badge tone="warn">Not yet</Badge>}
                {p.readiness.dl.weak.length > 0 && <span className="muted small"> still below 3/4: {p.readiness.dl.weak.join(', ')}</span>}
              </p>
            </Card>
            <Card title="Instructor notes" actions={<Button variant="secondary" onClick={share}>Parent link</Button>}>
              {link?.error && <Alert tone="warn">{link.error}</Alert>}
              {link?.url && (
                <Alert tone="success">
                  Read-only link, valid {link.days} days: <a href={link.url} target="_blank" rel="noreferrer">open</a>{' '}
                  · <a target="_blank" rel="noreferrer" href={`https://wa.me/?text=${encodeURIComponent(`FirstGear progress for ${p.learner.name}: ${link.url}`)}`}>send on WhatsApp</a>
                </Alert>
              )}
              {p.notes.length ? (
                <div className="stack">
                  {p.notes.slice((notesPage - 1) * 5, notesPage * 5).map((n, i) => (
                    <p key={i} className="small"><strong>{n.instructor_name}</strong> · {dateTime(n.starts_at)}<br />{n.note}</p>
                  ))}
                  {p.notes.length > 5 && (
                    <Pagination
                      page={notesPage}
                      totalPages={Math.max(1, Math.ceil(p.notes.length / 5))}
                      total={p.notes.length}
                      pageSize={5}
                      onPage={setNotesPage}
                    />
                  )}
                </div>
              ) : <Empty>No notes yet.</Empty>}
            </Card>
          </div>
        </>
      )}
    </Loading>
  );
}
