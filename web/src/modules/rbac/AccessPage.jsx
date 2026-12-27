import { memo, useCallback, useEffect, useState } from 'react';
import { api } from '../../api.js';
import { ROLE_LABEL, ROLE_TONE, useAuth } from '../../auth.jsx';
import { dateTime } from '../../format.js';
import { Alert, Badge, Button, Card, Empty, ErrorBox, Field, Loading, Page, Pagination, PasswordInput, useAsync, useDebouncedValue, useSubmit } from '../../ui.jsx';

const EMPTY_USER = { username: '', fullName: '', phone: '', email: '', password: '', role: 'STAFF', instructorId: '', learnerId: '' };

export default function AccessPage() {
  const { user: currentUser, refreshUser } = useAuth();
  const [userQ, setUserQ] = useState('');
  const [roleFilter, setRoleFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [userPage, setUserPage] = useState(1);
  const [auditQ, setAuditQ] = useState('');
  const [auditAllowed, setAuditAllowed] = useState('');
  const [auditPage, setAuditPage] = useState(1);
  const debouncedUserQ = useDebouncedValue(userQ).trim();
  const debouncedAuditQ = useDebouncedValue(auditQ).trim();

  const users = useAsync(
    (signal) =>
      api.get(
        '/rbac/users',
        {
          q: debouncedUserQ || undefined,
          role: roleFilter || undefined,
          isActive: statusFilter === '' ? undefined : statusFilter,
          page: userPage,
          pageSize: 8,
        },
        { signal }
      ),
    [debouncedUserQ, roleFilter, statusFilter, userPage]
  );
  const rolesData = useAsync((signal) => api.get('/rbac/roles', undefined, { signal }), []);
  const entities = useAsync((signal) => api.get('/rbac/entities', undefined, { signal }), []);
  const audit = useAsync(
    (signal) =>
      api.get(
        '/rbac/audit',
        {
          q: debouncedAuditQ || undefined,
          allowed: auditAllowed === '' ? undefined : auditAllowed,
          page: auditPage,
          pageSize: 12,
        },
        { signal }
      ),
    [debouncedAuditQ, auditAllowed, auditPage]
  );
  const [notice, setNotice] = useState(null);
  const reloadUsers = users.reload;
  const reloadRoles = rolesData.reload;
  const reloadAudit = audit.reload;

  const onCreated = useCallback((created) => {
    setNotice({ tone: 'success', text: `Created ${ROLE_LABEL[created.role]} account "${created.username}".` });
    reloadUsers();
    reloadAudit();
  }, [reloadUsers, reloadAudit]);

  const updateUser = useCallback(async (u, patch) => {
    try {
      await api.patch(`/rbac/users/${u.id}`, patch);
      setNotice({ tone: 'success', text: `Updated ${u.username}.` });
      reloadUsers();
      reloadAudit();
    } catch (err) {
      setNotice({ tone: 'danger', text: err.message });
    }
  }, [reloadUsers, reloadAudit]);

  const onPermissionsSaved = useCallback(async (role) => {
    setNotice({ tone: 'success', text: `Saved permissions for ${ROLE_LABEL[role]}.` });
    reloadRoles();
    reloadAudit();
    await refreshUser();
  }, [reloadRoles, reloadAudit, refreshUser]);

  return (
    <Page title="Users & Access" subtitle="Accounts, the role each person has, what every role may do, and who did what.">
      {notice && <Alert tone={notice.tone}>{notice.text}</Alert>}

      <div className="grid access-grid">
        <CreateUserForm entities={entities.data} onCreated={onCreated} />

        <Card
          title="User accounts"
          actions={
            <div className="filter-bar">
              <input
                type="search"
                placeholder="Search user"
                aria-label="Search users"
                value={userQ}
                onChange={(e) => { setUserQ(e.target.value); setUserPage(1); }}
              />
              <select value={roleFilter} onChange={(e) => { setRoleFilter(e.target.value); setUserPage(1); }} aria-label="Filter users by role">
                <option value="">All roles</option>
                <option value="OWNER">Owner</option>
                <option value="STAFF">Front desk</option>
                <option value="INSTRUCTOR">Instructor</option>
                <option value="LEARNER">Learner</option>
              </select>
              <select value={statusFilter} onChange={(e) => { setStatusFilter(e.target.value); setUserPage(1); }} aria-label="Filter users by status">
                <option value="">All</option>
                <option value="true">Active</option>
                <option value="false">Disabled</option>
              </select>
            </div>
          }
        >
          <Loading state={users}>
            {(res) => {
              const list = res?.items ?? res ?? [];
              return list.length ? (
                <div className="stack">
                  <UsersTable list={list} currentUserId={currentUser.id} onUpdate={updateUser} />
                  {res?.total != null && <Pagination {...res} onPage={setUserPage} />}
                </div>
              ) : (
                <Empty>No matching users.</Empty>
              );
            }}
          </Loading>
        </Card>
      </div>

      <Loading state={rolesData}>
        {(data) => <PermissionMatrix data={data} onSaved={onPermissionsSaved} />}
      </Loading>

      <AuditLog
        state={audit}
        q={auditQ}
        onQ={(val) => { setAuditQ(val); setAuditPage(1); }}
        allowed={auditAllowed}
        onAllowed={(val) => { setAuditAllowed(val); setAuditPage(1); }}
        onPage={setAuditPage}
      />
    </Page>
  );
}

// Holds its own state, so typing a new account re-renders this form only, not
// the accounts table, the permission matrix and the audit log below it.
function CreateUserForm({ entities, onCreated }) {
  const [form, setForm] = useState(EMPTY_USER);
  const set = (k) => (e) => {
    const value = e.target.value;
    setForm((f) => ({ ...f, [k]: value }));
  };
  const create = useSubmit(async () => {
    const created = await api.post('/rbac/users', {
      username: form.username,
      fullName: form.fullName,
      phone: form.phone || undefined,
      email: form.email || undefined,
      password: form.password,
      role: form.role,
      instructorId: form.role === 'INSTRUCTOR' && form.instructorId ? Number(form.instructorId) : null,
      learnerId: form.role === 'LEARNER' && form.learnerId ? Number(form.learnerId) : null,
    });
    setForm(EMPTY_USER);
    onCreated(created);
  });

  return (
    <Card title="Create user account">
      <ErrorBox error={create.error} />
      <form
        className="stack"
        onSubmit={(e) => {
          e.preventDefault();
          create.submit();
        }}
      >
        <div className="form-grid">
          <Field label="Username" error={create.fields.username}>
            <input value={form.username} onChange={set('username')} placeholder="e.g. priya.k" autoComplete="off" />
          </Field>
          <Field label="Full name" error={create.fields.fullName}>
            <input value={form.fullName} onChange={set('fullName')} placeholder="e.g. Priya Kulkarni" autoComplete="off" />
          </Field>
          <Field label="Role" error={create.fields.role}>
            <select
              value={form.role}
              onChange={(e) => {
                const role = e.target.value;
                setForm((f) => ({ ...f, role, instructorId: '', learnerId: '' }));
              }}
            >
              <option value="OWNER">Owner</option>
              <option value="STAFF">Front desk staff</option>
              <option value="INSTRUCTOR">Instructor</option>
              <option value="LEARNER">Learner</option>
            </select>
          </Field>
          <Field label="Password" error={create.fields.password}>
            <PasswordInput value={form.password} onChange={set('password')} placeholder="Min 6 characters" autoComplete="new-password" />
          </Field>
          <Field label="Phone (optional)" error={create.fields.phone}>
            <input value={form.phone} onChange={set('phone')} placeholder="10-digit mobile" inputMode="tel" autoComplete="off" />
          </Field>
          <Field label="Email (optional)" error={create.fields.email}>
            <input value={form.email} onChange={set('email')} placeholder="user@firstgear.in" type="email" autoComplete="off" />
          </Field>
          {form.role === 'INSTRUCTOR' && (
            <Field label="Link instructor profile" error={create.fields.instructorId}>
              <select value={form.instructorId} onChange={set('instructorId')}>
                <option value="">Choose instructor…</option>
                {(entities?.instructors ?? []).map((i) => (
                  <option key={i.id} value={i.id}>{i.name}</option>
                ))}
              </select>
            </Field>
          )}
          {form.role === 'LEARNER' && (
            <Field label="Link learner profile" error={create.fields.learnerId}>
              <select value={form.learnerId} onChange={set('learnerId')}>
                <option value="">Choose learner…</option>
                {(entities?.learners ?? []).map((l) => (
                  <option key={l.id} value={l.id}>{l.name} ({l.phone})</option>
                ))}
              </select>
            </Field>
          )}
        </div>
        <div>
          <Button type="submit" busy={create.busy}>Create user</Button>
        </div>
      </form>
    </Card>
  );
}

const UsersTable = memo(function UsersTable({ list, currentUserId, onUpdate }) {
  function resetPassword(u) {
    const password = window.prompt(`New password for ${u.username} (min 6 characters):`);
    if (password) onUpdate(u, { password });
  }
  return (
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
                  aria-label={`Role of ${u.username}`}
                  disabled={u.id === currentUserId || u.role === 'INSTRUCTOR' || u.role === 'LEARNER'}
                  title={u.role === 'INSTRUCTOR' || u.role === 'LEARNER' ? 'Profile-linked roles keep their link' : 'Change role'}
                  onChange={(e) => onUpdate(u, { role: e.target.value })}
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
                  <Button small variant="ghost" onClick={() => resetPassword(u)}>Reset password</Button>
                  {u.id !== currentUserId && (
                    <Button small variant={u.is_active ? 'danger' : 'secondary'} onClick={() => onUpdate(u, { isActive: !u.is_active })}>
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
  );
});

const PermissionMatrix = memo(function PermissionMatrix({ data, onSaved }) {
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
    <Card title="Permissions by role" actions={<span className="muted small">Checked here, enforced by the API and the database.</span>}>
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
                        aria-label={`${ROLE_LABEL[role]}: ${p.key}`}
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
              <td colSpan={2} className="muted small">Tick or untick, then save the role. The change applies at once.</td>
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
});

const AuditLog = memo(function AuditLog({ state, q, onQ, allowed, onAllowed, onPage }) {
  return (
    <Card
      title="Audit log"
      actions={
        <div className="filter-bar">
          <input
            type="search"
            placeholder="Search actor, action, target"
            aria-label="Search audit log"
            value={q}
            onChange={(e) => onQ(e.target.value)}
          />
          <select value={allowed} onChange={(e) => onAllowed(e.target.value)} aria-label="Filter audit result">
            <option value="">All results</option>
            <option value="true">Allowed</option>
            <option value="false">Denied</option>
          </select>
          <Button variant="ghost" small onClick={state.reload}>Refresh</Button>
        </div>
      }
    >
      <Loading state={state}>
        {(res) => {
          const rows = res?.items ?? res ?? [];
          return rows.length ? (
            <div className="stack">
              <div className="table-wrap">
                <table>
                  <thead><tr><th>When</th><th>Actor</th><th>Action</th><th>Target</th><th>Result</th></tr></thead>
                  <tbody>
                    {rows.map((a) => (
                      <tr key={a.id} className={!a.allowed ? 'highlight' : undefined}>
                        <td className="small nowrap">{dateTime(a.created_at)}</td>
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
              {res?.total != null && <Pagination {...res} onPage={onPage} />}
            </div>
          ) : (
            <Empty>No audit events yet.</Empty>
          );
        }}
      </Loading>
    </Card>
  );
});
