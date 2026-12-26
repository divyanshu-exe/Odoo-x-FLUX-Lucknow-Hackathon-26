import { useState } from 'react';
import { ROLE_LABEL, ROLE_TONE, useAuth } from '../../auth.jsx';
import { Alert, Badge, Button, Card, ErrorBox, Field, Page, useSubmit } from '../../ui.jsx';

export default function AccountPage() {
  const { user, changePassword } = useAuth();
  const [form, setForm] = useState({ currentPassword: '', newPassword: '', confirmPassword: '' });
  const [notice, setNotice] = useState(null);

  const save = useSubmit(async () => {
    if (form.newPassword !== form.confirmPassword) {
      throw new Error('New password and confirmation do not match.');
    }
    await changePassword(form.currentPassword, form.newPassword);
    setForm({ currentPassword: '', newPassword: '', confirmPassword: '' });
    setNotice('Password updated successfully.');
  });

  return (
    <Page title="My account" subtitle="Your signed-in role, active permissions, and password settings.">
      <div className="grid grid-2">
        <Card title="Profile & role">
          <p>
            <strong>{user.fullName}</strong>{' '}
            <Badge tone={ROLE_TONE[user.role] ?? 'neutral'}>{ROLE_LABEL[user.role] ?? user.role}</Badge>
          </p>
          <p className="muted small">
            Username: <code>@{user.username}</code>
            {user.phone ? ` · Phone: ${user.phone}` : ''}
            {user.email ? ` · Email: ${user.email}` : ''}
          </p>
          <div>
            <div className="field-label" style={{ marginBottom: 6 }}>
              Active permissions ({user.permissions.length})
            </div>
            <div className="row">
              {user.permissions.map((p) => (
                <Badge key={p} tone="info">{p}</Badge>
              ))}
            </div>
          </div>
        </Card>

        <Card title="Change password">
          {notice && <Alert tone="success">{notice}</Alert>}
          <ErrorBox error={save.error} />
          <form
            className="stack"
            onSubmit={(e) => {
              e.preventDefault();
              setNotice(null);
              save.submit();
            }}
          >
            <Field label="Current password" error={save.fields.currentPassword}>
              <input
                type="password"
                value={form.currentPassword}
                onChange={(e) => setForm({ ...form, currentPassword: e.target.value })}
                required
              />
            </Field>
            <Field label="New password" error={save.fields.newPassword}>
              <input
                type="password"
                value={form.newPassword}
                onChange={(e) => setForm({ ...form, newPassword: e.target.value })}
                placeholder="Minimum 6 characters"
                required
              />
            </Field>
            <Field label="Confirm new password">
              <input
                type="password"
                value={form.confirmPassword}
                onChange={(e) => setForm({ ...form, confirmPassword: e.target.value })}
                required
              />
            </Field>
            <div>
              <Button type="submit" busy={save.busy}>Update password</Button>
            </div>
          </form>
        </Card>
      </div>
    </Page>
  );
}
