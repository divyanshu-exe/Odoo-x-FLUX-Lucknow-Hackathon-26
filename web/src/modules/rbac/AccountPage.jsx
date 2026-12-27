import { useState } from 'react';
import { ROLE_LABEL, ROLE_TONE, useAuth } from '../../auth.jsx';
import { Avatar } from '../../portals/shared.jsx';
import { Alert, Badge, Button, Card, ErrorBox, Field, Page, PasswordInput, useSubmit } from '../../ui.jsx';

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

  const isLearner = user.role === 'LEARNER';
  return (
    <Page
      title="My account"
      subtitle={isLearner ? 'Your sign-in details and password.' : 'Your signed-in role, active permissions, and password settings.'}
    >
      <div className="grid grid-2">
        <Card title="Profile & role">
          <div className="account-head">
            <Avatar name={user.fullName} size="xl" />
            <div>
              <h2>{user.fullName}</h2>
              <Badge tone={ROLE_TONE[user.role] ?? 'neutral'}>{ROLE_LABEL[user.role] ?? user.role}</Badge>
            </div>
          </div>
          <dl className="account-facts">
            <div><dt>Username</dt><dd><code>@{user.username}</code></dd></div>
            {user.phone && <div><dt>Phone</dt><dd>{user.phone}</dd></div>}
            {user.email && <div><dt>Email</dt><dd>{user.email}</dd></div>}
          </dl>
          {!isLearner && (
            <div>
              <div className="field-label perm-label">
                Active permissions ({user.permissions.length})
              </div>
              <div className="row">
                {user.permissions.map((p) => (
                  <Badge key={p} tone="info">{p}</Badge>
                ))}
              </div>
            </div>
          )}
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
              <PasswordInput
                value={form.currentPassword}
                onChange={(e) => setForm({ ...form, currentPassword: e.target.value })}
                placeholder="Enter current password"
                autoComplete="current-password"
                required
              />
            </Field>
            <Field label="New password" error={save.fields.newPassword}>
              <PasswordInput
                value={form.newPassword}
                onChange={(e) => setForm({ ...form, newPassword: e.target.value })}
                placeholder="At least 8 characters"
                autoComplete="new-password"
                required
              />
            </Field>
            <Field label="Confirm new password">
              <PasswordInput
                value={form.confirmPassword}
                onChange={(e) => setForm({ ...form, confirmPassword: e.target.value })}
                placeholder="Re-enter new password"
                autoComplete="new-password"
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
