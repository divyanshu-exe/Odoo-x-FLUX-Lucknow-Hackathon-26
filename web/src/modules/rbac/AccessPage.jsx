import { useEffect, useState } from 'react';
import { api } from '../../api.js';
import { ROLE_LABEL, ROLE_TONE, useAuth } from '../../auth.jsx';
import { dateTime } from '../../format.js';
import { Alert, Badge, Button, Card, Empty, ErrorBox, Field, Loading, Page, useAsync, useSubmit } from '../../ui.jsx';

export default function AccessPage() {
  const { user: currentUser, refreshUser } = useAuth();
  const users = useAsync(() => api.get('/rbac/users'), []);
  const rolesData = useAsync(() => api.get('/rbac/roles'), []);
  const entities = useAsync(() => api.get('/rbac/entities'), []);
  const audit = useAsync(() => api.get('/rbac/audit', { limit: 40 }), []);
  const [notice, setNotice] = useState(null);

  const [form, setForm] = useState({
    username: '',
    fullName: '',
    phone: '',
    email: '',
    password: '',
    role: 'STAFF',
    instructorId: '',
    learnerId: '',
  });

  const create = useSubmit(async () => {
    const payload = {
      username: form.username,
      fullName: form.fullName,
      phone: form.phone || undefined,
      email: form.email || undefined,
      password: form.password,
      role: form.role,
      instructorId: form.role === 'INSTRUCTOR' && form.instructorId ? Number(form.instructorId) : null,
      learnerId: form.role === 'LEARNER' && form.learnerId ? Number(form.learnerId) : null,
    };
    const created = await api.post('/rbac/users', payload);
    setNotice({ tone: 'success', text: `Created ${ROLE_LABEL[created.role]} account "${created.username}".` });
    setForm({ username: '', fullName: '', phone: '', email: '', password: '', role: 'STAFF', instructorId: '', learnerId: '' });
    users.reload();
    audit.reload();
  });

  async function updateUser(u, patch) {
    try {
      await api.patch(`/rbac/users/${u.id}`, patch);
      setNotice({ tone: 'success', text: `Updated ${u.username}.` });
      users.reload();
      audit.reload();
    } catch (err) {
      setNotice({ tone: 'danger', text: err.message });
    }
  }

  async function resetPassword(u) {
    const password = window.prompt(`New password for ${u.username} (min 6 characters):`);
    if (!password) return;
    await updateUser(u, { password });
  }

  return (
    <Page title="Users & Access" subtitle="Manage accounts, role assignments, permissions matrix, and security audit logs.">
      {notice && <Alert tone={notice.tone}>{notice.text}</Alert>}

      <div className="grid access-grid">
        <Card title="Create user account">
          <ErrorBox error={create.error} />
          <div className="form-grid">
            <Field label="Username" error={create.fields.username}>
              <input
                value={form.username}
                onChange={(e) => setForm({ ...form, username: e.target.value })}
                placeholder="e.g. priya.k"
              />
            </Field>
            <Field label="Full name" error={create.fields.fullName}>
              <input
                value={form.fullName}
                onChange={(e) => setForm({ ...form, fullName: e.target.value })}
                placeholder="e.g. Priya Kulkarni"
              />
            </Field>
            <Field label="Role" error={create.fields.role}>
              <select
                value={form.role}
                onChange={(e) => setForm({ ...form, role: e.target.value, instructorId: '', learnerId: '' })}
              >
                <option value="OWNER">Owner</option>
                <option value="STAFF">Front desk staff</option>
                <option value="INSTRUCTOR">Instructor</option>
                <option value="LEARNER">Learner</option>
              </select>
            </Field>
            <Field label="Password" error={create.fields.password}>
              <input
                type="password"
                value={form.password}
                onChange={(e) => setForm({ ...form, password: e.target.value })}
                placeholder="Min 6 characters"
              />
            </Field>
            <Field label="Phone (optional)" error={create.fields.phone}>
              <input
                value={form.phone}
                onChange={(e) => setForm({ ...form, phone: e.target.value })}
                placeholder="10-digit mobile"
              />
            </Field>
            <Field label="Email (optional)" error={create.fields.email}>
              <input
                value={form.email}
                onChange={(e) => setForm({ ...form, email: e.target.value })}
                placeholder="user@firstgear.in"
              />
            </Field>
            {form.role === 'INSTRUCTOR' && (
              <Field label="Link instructor profile" error={create.fields.instructorId}>
                <select value={form.instructorId} onChange={(e) => setForm({ ...form, instructorId: e.target.value })}>
                  <option value="">Choose instructor…</option>
                  {(entities.data?.instructors ?? []).map((i) => (
                    <option key={i.id} value={i.id}>{i.name}</option>
                  ))}
                </select>
              </Field>
            )}
            {form.role === 'LEARNER' && (
              <Field label="Link learner profile" error={create.fields.learnerId}>
                <select value={form.learnerId} onChange={(e) => setForm({ ...form, learnerId: e.target.value })}>
                  <option value="">Choose learner…</option>
                  {(entities.data?.learners ?? []).map((l) => (
                    <option key={l.id} value={l.id}>{l.name} ({l.phone})</option>
                  ))}
                </select>
              </Field>
            )}
          </div>
          <div>
            <Button busy={create.busy} onClick={() => create.submit()}>Create user</Button>
          </div>
        </Card>

        <Card title="User accounts">
          <Loading state={users}>
            {(list) => (
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr><th>User</th><th>Role</th><th>Linked profile</th><th>Status</th><th /></tr>
                  </thead>
                  <tbody>
                    {list.map((u) => (
                      <tr key={u.id}>
                        <td>
                          <strong>{u.full_name}</strong>
                          <div className="muted small">@{u.username}{u.phone ? ` · ${u.phone}` : ''}</div>
                        </td>
                        <td>
                          <select
                            value={u.role}
                            disabled={u.id === currentUser.id || u.role === 'INSTRUCTOR' || u.role === 'LEARNER'}
                            title={u.role === 'INSTRUCTOR' || u.role === 'LEARNER' ? 'Profile-linked roles keep their link' : 'Change role'}
                            onChange={(e) => updateUser(u, { role: e.target.value })}
                          >
                            <option value="OWNER">Owner</option>
                            <option value="STAFF">Front desk staff</option>
                            <option value="INSTRUCTOR" disabled={!u.instructor_id}>Instructor</option>
                            <option value="LEARNER" disabled={!u.learner_id}>Learner</option>
                          </select>
                        </td>
                        <td className="small">
                          {u.instructor_name ? `Instructor: ${u.instructor_name}` : u.learner_name ? `Learner: ${u.learner_name}` : '—'}
                        </td>
                        <td>
                          <Badge tone={u.is_active ? 'success' : 'danger'}>{u.is_active ? 'Active' : 'Disabled'}</Badge>
                        </td>
                        <td className="right">
                          <div className="row">
                            <Button small variant="ghost" onClick={() => resetPassword(u)}>Reset PW</Button>
                            {u.id !== currentUser.id && (
                              <Button
                                small
                                variant={u.is_active ? 'danger' : 'secondary'}
                                onClick={() => updateUser(u, { isActive: !u.is_active })}
                              >
                                {u.is_active ? 'Disable' : 'Enable'}
                              </Button>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Loading>
        </Card>
      </div>

      <Loading state={rolesData}>
        {(data) => (
          <PermissionMatrix
            data={data}
            onSaved={async (role) => {
              setNotice({ tone: 'success', text: `Saved permissions for ${ROLE_LABEL[role]}.` });
              rolesData.reload();
              audit.reload();
              await refreshUser();
            }}
          />
        )}
      </Loading>

      <Card title="Recent security & RBAC audit log" actions={<Button variant="ghost" small onClick={audit.reload}>Refresh</Button>}>
        <Loading state={audit}>
          {(rows) =>
            rows.length ? (
              <div className="table-wrap">
                <table>
                  <thead><tr><th>When</th><th>Actor</th><th>Action</th><th>Target</th><th>Result</th></tr></thead>
                  <tbody>
                    {rows.map((a) => (
                      <tr key={a.id} className={!a.allowed ? 'highlight' : ''}>
                        <td className="small">{dateTime(a.created_at)}</td>
                        <td className="small">
                          {a.full_name ?? 'Anonymous'}{' '}
                          {a.actor_role && <Badge tone={ROLE_TONE[a.actor_role] ?? 'neutral'}>{a.actor_role}</Badge>}
                        </td>
                        <td><strong>{a.action}</strong></td>
                        <td className="small muted">{a.target ?? '—'}</td>
                        <td><Badge tone={a.allowed ? 'success' : 'danger'}>{a.allowed ? 'Allowed' : 'Denied'}</Badge></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <Empty>No audit events yet.</Empty>
            )
          }
        </Loading>
      </Card>
    </Page>
  );
}

function PermissionMatrix({ data, onSaved }) {
  const [matrix, setMatrix] = useState(data.rolePermissions);
  useEffect(() => setMatrix(data.rolePermissions), [data.rolePermissions]);

  const saveRole = useSubmit(async (role) => {
    await api.put(`/rbac/roles/${role}/permissions`, { permissions: matrix[role] ?? [] });
    await onSaved(role);
  });

  function toggle(role, perm) {
    setMatrix((prev) => {
      const current = new Set(prev[role] ?? []);
      if (current.has(perm)) current.delete(perm);
      else current.add(perm);
      return { ...prev, [role]: [...current] };
    });
  }

  return (
    <Card title="Role-Permission Matrix (live database enforcement)">
      <ErrorBox error={saveRole.error} />
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Permission</th>
              <th>Module</th>
              {data.roles.map((r) => (
                <th key={r} className="right">
                  {ROLE_LABEL[r]}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {data.catalog.map((p) => (
              <tr key={p.key}>
                <td>
                  <strong><code>{p.key}</code></strong>
                  <div className="muted small">{p.label}</div>
                </td>
                <td><Badge>{p.group}</Badge></td>
                {data.roles.map((role) => {
                  const checked = (matrix[role] ?? []).includes(p.key);
                  const locked = role === 'OWNER' && p.key === 'rbac:manage';
                  return (
                    <td key={role} className="right">
                      <input
                        type="checkbox"
                        checked={checked}
                        disabled={locked}
                        title={locked ? 'Owner always keeps rbac:manage' : `${role}: ${p.key}`}
                        onChange={() => toggle(role, p.key)}
                      />
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr>
              <td colSpan={2} className="muted small">Toggle checkboxes and save a role to update backend + UI permissions immediately.</td>
              {data.roles.map((role) => (
                <td key={role} className="right">
                  <Button small variant="secondary" busy={saveRole.busy} onClick={() => saveRole.submit(role)}>
                    Save {ROLE_LABEL[role].split(' ')[0]}
                  </Button>
                </td>
              ))}
            </tr>
          </tfoot>
        </table>
      </div>
    </Card>
  );
}
