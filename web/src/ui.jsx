import { Component, useCallback, useEffect, useRef, useState } from 'react';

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
      {busy ? (
        <>
          <span className="spinner" aria-hidden="true" />
          Please wait…
        </>
      ) : (
        children
      )}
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

// The school's logo: a learner "L" plate.
export const BrandMark = ({ size = 'md' }) => (
  <span className={`brand-mark brand-mark-${size}`} aria-hidden="true">L</span>
);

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
  if (state.loading && !state.data) return <Spinner />;
  return children(state.data);
}

export const Spinner = ({ text = 'Loading…' }) => (
  <p className="loading-line" role="status">
    <span className="spinner" aria-hidden="true" />
    {text}
  </p>
);

// Horizontal bar: `value` of `max` done, plus an optional lighter `extra` part
// (for example lessons booked but not yet taken).
export function ProgressBar({ value = 0, max = 1, extra = 0, label }) {
  const pct = (n) => `${Math.max(0, Math.min(100, (100 * n) / Math.max(1, max)))}%`;
  return (
    <div className="progress-track" role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={max} aria-valuenow={value}>
      <div className="progress-fill" style={{ width: pct(value) }} />
      {extra > 0 && <div className="progress-fill is-booked" style={{ width: pct(extra) }} />}
    </div>
  );
}

// Circular meter with a big number in the middle.
export function ProgressRing({ value = 0, max = 1, extra = 0, size = 132, stroke = 12, children, label }) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const part = (n) => Math.max(0, Math.min(1, n / Math.max(1, max)));
  const done = part(value);
  const booked = part(value + extra);
  return (
    <div className="ring" style={{ width: size, height: size }} role="img" aria-label={label}>
      <svg width={size} height={size} aria-hidden="true">
        <circle className="ring-track" cx={size / 2} cy={size / 2} r={r} strokeWidth={stroke} fill="none" />
        {/* Zero-length round-capped arcs would still draw a dot, so empty parts are skipped. */}
        {booked > done && (
          <circle className="ring-booked" cx={size / 2} cy={size / 2} r={r} strokeWidth={stroke} fill="none"
            strokeDasharray={c} strokeDashoffset={c * (1 - booked)} strokeLinecap="round" />
        )}
        {done > 0 && (
          <circle className="ring-fill" cx={size / 2} cy={size / 2} r={r} strokeWidth={stroke} fill="none"
            strokeDasharray={c} strokeDashoffset={c * (1 - done)} strokeLinecap="round" />
        )}
      </svg>
      <div className="ring-label">{children}</div>
    </div>
  );
}

// Loads data and gives back { data, error, loading, reload }.
// fn receives an AbortSignal; pass it on (api.get(path, params, { signal })) and
// a request that is no longer needed is cancelled: the user typed another
// letter, picked another day, or left the page. Whether or not fn uses it, a
// response that arrives after a newer request started is ignored, so a slow old
// answer can never overwrite a newer one on screen.
export function useAsync(fn, deps = []) {
  const [state, setState] = useState({ loading: true, data: null, error: null });
  const latest = useRef(null);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const run = useCallback(() => {
    latest.current?.abort();
    const controller = new AbortController();
    latest.current = controller;
    const isLatest = () => latest.current === controller && !controller.signal.aborted;
    setState((s) => (s.loading ? s : { ...s, loading: true }));
    return new Promise((resolve) => resolve(fn(controller.signal))).then(
      (data) => isLatest() && setState({ loading: false, data, error: null }),
      (error) => isLatest() && setState({ loading: false, data: null, error })
    );
  }, deps);
  useEffect(() => {
    run();
    return () => latest.current?.abort();
  }, [run]);
  return { ...state, reload: run };
}

// Returns `value` once it has stopped changing for `ms`. Search boxes use it so
// the server is asked once per pause in typing, not once per key press.
export function useDebouncedValue(value, ms = 250) {
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setSettled(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return settled;
}

// Keeps a crash in one page (or a page chunk that failed to download after a
// new deploy) from blanking the whole app. resetKey: clear the error on navigation.
export class ErrorBoundary extends Component {
  state = { error: null };

  static getDerivedStateFromError(error) {
    return { error };
  }

  componentDidUpdate(prev) {
    if (this.state.error && prev.resetKey !== this.props.resetKey) this.setState({ error: null });
  }

  render() {
    if (!this.state.error) return this.props.children;
    return (
      <Alert tone="danger">
        This page could not be shown: {this.state.error.message}{' '}
        <button type="button" className="btn btn-ghost btn-small" onClick={() => window.location.reload()}>Reload</button>
      </Alert>
    );
  }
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
