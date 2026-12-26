import { useCallback, useEffect, useState } from 'react';

// Small shared component kit so every page looks the same.

export function Page({ title, subtitle, actions, children }) {
  return (
    <div className="page">
      <header className="page-head">
        <div>
          <h1>{title}</h1>
          {subtitle && <p className="muted">{subtitle}</p>}
        </div>
        {actions && <div className="row">{actions}</div>}
      </header>
      {children}
    </div>
  );
}

export function Card({ title, actions, children, className = '' }) {
  return (
    <section className={`card ${className}`}>
      {(title || actions) && (
        <div className="card-head">
          {title && <h2>{title}</h2>}
          {actions && <div className="row">{actions}</div>}
        </div>
      )}
      {children}
    </section>
  );
}

export function Button({ variant = 'primary', small = false, busy = false, className = '', children, disabled, ...props }) {
  return (
    <button type="button" {...props} className={`btn btn-${variant}${small ? ' btn-small' : ''} ${className}`.trim()} disabled={busy || disabled}>
      {busy ? 'Please wait…' : children}
    </button>
  );
}

export function Field({ label, error, hint, children }) {
  const message = Array.isArray(error) ? error[0] : error;
  return (
    <label className={`field ${message ? 'has-error' : ''}`}>
      <span className="field-label">{label}</span>
      {children}
      {message ? <small className="error-text">{message}</small> : hint ? <small className="muted">{hint}</small> : null}
    </label>
  );
}

export const Badge = ({ tone = 'neutral', children }) => <span className={`badge badge-${tone}`}>{children}</span>;

export const Alert = ({ tone = 'info', children }) => <div className={`alert alert-${tone}`}>{children}</div>;

export const ErrorBox = ({ error }) => (error ? <Alert tone="danger">{error.message}</Alert> : null);

export const Empty = ({ children }) => <p className="empty">{children}</p>;

export function Stat({ label, value, hint, tone = 'neutral' }) {
  return (
    <div className={`stat stat-${tone}`}>
      <span className="stat-label">{label}</span>
      <strong className="stat-value">{value}</strong>
      {hint && <span className="muted small">{hint}</span>}
    </div>
  );
}

export function Loading({ state, children }) {
  if (state.error) return <ErrorBox error={state.error} />;
  if (state.loading && !state.data) return <p className="muted">Loading…</p>;
  return children(state.data);
}

// Loads data and gives back { data, error, loading, reload }.
export function useAsync(fn, deps = []) {
  const [state, setState] = useState({ loading: true, data: null, error: null });
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const run = useCallback(() => {
    setState((s) => ({ ...s, loading: true }));
    return fn().then(
      (data) => setState({ loading: false, data, error: null }),
      (error) => setState({ loading: false, data: null, error })
    );
  }, deps);
  useEffect(() => {
    run();
  }, [run]);
  return { ...state, reload: run };
}

// Wraps a form submit: busy flag, top-level error and per-field errors from the API.
export function useSubmit(fn) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [fields, setFields] = useState({});
  const submit = async (...args) => {
    setBusy(true);
    setError(null);
    setFields({});
    try {
      return await fn(...args);
    } catch (err) {
      setError(err);
      setFields(err.fields ?? {});
      return undefined;
    } finally {
      setBusy(false);
    }
  };
  return { submit, busy, error, fields, setError };
}
