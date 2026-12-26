import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, clearAuthToken, getAuthToken, setAuthToken } from './api.js';
import Icon from './icons.jsx';
import { Alert, Card, Page } from './ui.jsx';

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

// Each role has its own portal (see App.jsx) and every portal starts at its
// own home page, so all roles land on "/" after signing in.
export const ROLE_HOME = {
  OWNER: '/',
  STAFF: '/',
  INSTRUCTOR: '/',
  LEARNER: '/',
};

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
      setUser(null);
      return null;
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refreshUser();
    const onUnauthorized = () => {
      setUser(null);
      setLoading(false);
    };
    window.addEventListener('firstgear:unauthorized', onUnauthorized);
    return () => window.removeEventListener('firstgear:unauthorized', onUnauthorized);
  }, [refreshUser]);

  async function login(identifier, password, expectedRole) {
    const res = await api.post('/auth/login', {
      identifier,
      password,
      ...(expectedRole ? { expectedRole } : {}),
    });
    setAuthToken(res.token);
    setUser(res.user);
    return res.user;
  }

  async function activateLearner(payload) {
    const res = await api.post('/auth/activate-learner', payload);
    setAuthToken(res.token);
    setUser(res.user);
    return res.user;
  }

  async function changePassword(currentPassword, newPassword) {
    return api.post('/auth/change-password', { currentPassword, newPassword });
  }

  async function logout() {
    try {
      if (getAuthToken()) await api.post('/auth/logout', {});
    } catch {
      // Clear local session regardless of network state.
    }
    clearAuthToken();
    setUser(null);
  }

  const hasPermission = useCallback(
    (perm) => Boolean(user?.permissions?.includes(perm)),
    [user]
  );

  const hasAnyPermission = useCallback(
    (perms) => !perms?.length || perms.some((p) => user?.permissions?.includes(p)),
    [user]
  );

  return (
    <AuthContext.Provider
      value={{ user, loading, login, activateLearner, changePassword, logout, refreshUser, hasPermission, hasAnyPermission }}
    >
      {children}
    </AuthContext.Provider>
  );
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
    <Page title="Access denied" subtitle="Role-Based Access Control blocked this page.">
      <Card>
        <div className="state-box">
          <span className="state-icon"><Icon name="lock" size={28} /></span>
          <Alert tone="danger">
            Your account (<strong>{user?.fullName}</strong> · <strong>{ROLE_LABEL[user?.role] ?? user?.role}</strong>) does not have permission to view this screen.
          </Alert>
          <p className="muted small">
            Required permission: <code>{(permissions ?? []).join(' or ')}</code>. Ask the school owner to update role permissions in <strong>Users &amp; Access</strong> if needed.
          </p>
          <Link className="btn btn-primary" to="/">Back to home</Link>
        </div>
      </Card>
    </Page>
  );
}
