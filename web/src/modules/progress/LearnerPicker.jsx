import { useState } from 'react';
import { api } from '../../api.js';
import { useAsync, useDebouncedValue } from '../../ui.jsx';

// Small search-and-pick box reused by the progress and practice pages.
export default function LearnerPicker({ value, onChange }) {
  const [q, setQ] = useState('');
  const query = useDebouncedValue(q);
  const list = useAsync((signal) => api.get('/scheduling/learners', { q: query }, { signal }), [query]);
  return (
    <div className="row">
      <input placeholder="Search learner name or phone" value={q} onChange={(e) => setQ(e.target.value)} />
      <select value={value ?? ''} onChange={(e) => onChange(e.target.value ? Number(e.target.value) : null)}>
        <option value="">Choose a learner…</option>
        {(list.data ?? []).map((l) => (
          <option key={l.id} value={l.id}>{l.full_name}{l.course_name ? ` · ${l.course_name}` : ''}</option>
        ))}
      </select>
    </div>
  );
}
