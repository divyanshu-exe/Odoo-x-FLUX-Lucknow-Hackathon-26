import { useRef, useState } from 'react';
import { ROLE_LABEL, ROLE_TONE, useAuth } from '../../auth.jsx';
import { Avatar } from '../../portals/shared.jsx';
import { Alert, Badge, Button, Card, ErrorBox, Field, Page, PasswordInput, useSubmit } from '../../ui.jsx';

// Resize image client-side to a crisp square thumbnail so uploads stay tiny and fast.
function resizeToDataUrl(file, maxSize = 256) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read the selected image.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Selected file is not a valid image.'));
      img.onload = () => {
        const scale = Math.min(1, maxSize / Math.max(img.width, img.height));
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(img.width * scale));
        canvas.height = Math.max(1, Math.round(img.height * scale));
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL('image/jpeg', 0.85));
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  });
}

export default function AccountPage() {
  const { user, changePassword, updateAvatar } = useAuth();
  const [form, setForm] = useState({ currentPassword: '', newPassword: '', confirmPassword: '' });
  const [notice, setNotice] = useState(null);
  const [photoNotice, setPhotoNotice] = useState(null);
  const fileRef = useRef(null);

  const uploadPhoto = useSubmit(async (file) => {
    if (!file) return;
    if (!file.type.startsWith('image/')) throw new Error('Choose a PNG, JPEG, or WebP image.');
    if (file.size > 5 * 1024 * 1024) throw new Error('Image must be 5 MB or smaller.');
    const dataUrl = await resizeToDataUrl(file);
    await updateAvatar(dataUrl);
    setPhotoNotice('Profile photo updated.');
  });

  const removePhoto = useSubmit(async () => {
    await updateAvatar(null);
    setPhotoNotice('Profile photo removed.');
  });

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
      subtitle={isLearner ? 'Your sign-in details, photo and password.' : 'Your signed-in role, photo, active permissions, and password settings.'}
    >
      <div className="grid grid-2">
        <Card title="Profile & role">
          <div className="account-head">
            <Avatar name={user.fullName} src={user.avatarUrl} size="xl" />
            <div className="stack stack-tight">
              <h2>{user.fullName}</h2>
              <div><Badge tone={ROLE_TONE[user.role] ?? 'neutral'}>{ROLE_LABEL[user.role] ?? user.role}</Badge></div>
              <div className="row">
                <input
                  ref={fileRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  hidden
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    e.target.value = '';
                    setPhotoNotice(null);
                    if (file) uploadPhoto.submit(file);
                  }}
                />
                <Button variant="secondary" small busy={uploadPhoto.busy} onClick={() => fileRef.current?.click()}>
                  {user.avatarUrl ? 'Change photo' : 'Upload photo'}
                </Button>
                {user.avatarUrl && (
                  <Button variant="ghost" small busy={removePhoto.busy} onClick={() => { setPhotoNotice(null); removePhoto.submit(); }}>
                    Remove
                  </Button>
                )}
              </div>
            </div>
          </div>
          {photoNotice && <Alert tone="success">{photoNotice}</Alert>}
          <ErrorBox error={uploadPhoto.error ?? removePhoto.error} />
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
                placeholder="Minimum 6 characters"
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
