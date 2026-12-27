import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, clearAuthToken, getAuthToken, setAuthToken } from './api.js';
import Icon from './icons.jsx';
import { Alert, Card, Page, clearAsyncCache } from './ui.jsx';

const AuthContext = createContext(null);

export const ROLE_LABEL = {
  OWNER: 'Owner',
  STAFF: 'Front desk staff',
  INSTRUCTOR: 'Instructor',
  LEARNER: 'Learner',
};

export const ROLE_TONE = {
  OWNER: 'success',
  STAFF: 'info',
  INSTRUCTOR: 'warn',
  LEARNER: 'neutral',
};

// Starts a new session in the browser: remembered answers belong to the
// previous person, so they go (see useAsync's cache in ui.jsx).
function startSession(setUser, user) {
  clearAsyncCache();
  setUser(user);
}

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(() => Boolean(getAuthToken()));

  const refreshUser = useCallback(async () => {
    if (!getAuthToken()) {
      setUser(null);
      setLoading(false);
      return null;
    }
    setLoading(true);
    try {
      const { user: me } = await api.get('/auth/me');
      setUser(me);
      return me;
    } catch {
      clearAuthToken();
      startSession(setUser, null);
      return null;
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refreshUser();
    const onUnauthorized = () => {
      startSession(setUser, null);
      setLoading(false);
    };
    window.addEventListener('firstgear:unauthorized', onUnauthorized);
    return () => window.removeEventListener('firstgear:unauthorized', onUnauthorized);
  }, [refreshUser]);

  const login = useCallback(async (identifier, password, expectedRole) => {
    const res = await api.post('/auth/login', {
      identifier,
      password,
      ...(expectedRole ? { expectedRole } : {}),
    });
    setAuthToken(res.token);
    startSession(setUser, res.user);
    return res.user;
  }, []);

  const activateLearner = useCallback(async (payload) => {
    const res = await api.post('/auth/activate-learner', payload);
    setAuthToken(res.token);
    startSession(setUser, res.user);
    return res.user;
  }, []);

  const changePassword = useCallback(
    (currentPassword, newPassword) => api.post('/auth/change-password', { currentPassword, newPassword }),
    []
  );

  const updateAvatar = useCallback(async (avatarUrl) => {
    const res = await api.patch('/auth/avatar', { avatarUrl });
    setUser((prev) => (prev ? { ...prev, avatarUrl: res.avatarUrl } : prev));
    return res.avatarUrl;
  }, []);

  const logout = useCallback(async () => {
    try {
      if (getAuthToken()) await api.post('/auth/logout', {});
    } catch {
      // Clear local session regardless of network state.
    }
    clearAuthToken();
    startSession(setUser, null);
  }, []);

  // Permission checks run for every menu entry and widget, so they look up a Set.
  const permissions = useMemo(() => new Set(user?.permissions ?? []), [user]);
  const hasPermission = useCallback((perm) => permissions.has(perm), [permissions]);
  const hasAnyPermission = useCallback(
    (perms) => !perms?.length || perms.some((p) => permissions.has(p)),
    [permissions]
  );

  // One object per change of user or loading state, so components that read
  // the context are not re-rendered for nothing.
  const value = useMemo(
    () => ({ user, loading, login, activateLearner, changePassword, updateAvatar, logout, refreshUser, hasPermission, hasAnyPermission }),
    [user, loading, login, activateLearner, changePassword, updateAvatar, logout, refreshUser, hasPermission, hasAnyPermission]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}

export function RequirePermission({ permissions, children }) {
  const { user, hasAnyPermission } = useAuth();
  if (hasAnyPermission(permissions)) return children;
  return (
    <Page title="Access denied" subtitle="Your role cannot open this page.">
      <Card>
        <div className="state-box">
          <span className="state-icon"><Icon name="lock" size={28} /></span>
          <Alert tone="danger">
            Your account (<strong>{user?.fullName}</strong> · <strong>{ROLE_LABEL[user?.role] ?? user?.role}</strong>) does not have permission to view this screen.
          </Alert>
          <p className="muted small">
            Required permission: <code>{(permissions ?? []).join(' or ')}</code>. The school owner can grant it in <strong>Users &amp; Access</strong>.
          </p>
          <Link className="btn btn-primary" to="/">Back to home</Link>
        </div>
      </Card>
    </Page>
  );
}
