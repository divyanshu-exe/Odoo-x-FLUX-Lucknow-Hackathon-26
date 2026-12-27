import { Component, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Icon from './icons.jsx';

// Small shared component kit so every page looks the same.

export function Page({ title, subtitle, actions, children }) {
  return (
    <div className="page">
      <header className="page-head">
        <div className="page-title">
          <h1>{title}</h1>
          {subtitle && <p className="muted">{subtitle}</p>}
        </div>
        {actions && <div className="row page-actions">{actions}</div>}
      </header>
      {children}
    </div>
  );
}

export function Card({ title, actions, children, className = '' }) {
  return (
    <section className={`card ${className}`.trim()}>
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

export function PasswordInput({ className = '', ...props }) {
  const [visible, setVisible] = useState(false);
  return (
    <div className="password-wrap">
      <input {...props} type={visible ? 'text' : 'password'} className={`password-input ${className}`.trim()} />
      <button
        type="button"
        className="password-toggle"
        onClick={() => setVisible((v) => !v)}
        aria-label={visible ? 'Hide password' : 'Show password'}
        aria-pressed={visible}
        title={visible ? 'Hide password' : 'Show password'}
      >
        <Icon name={visible ? 'eyeOff' : 'eye'} size={17} />
      </button>
    </div>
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

// Odoo's status bar: the stages of a process as arrows, the current one filled.
// steps: [{ key, label }]; current: key of the stage reached; failed: show the
// current stage in red (for example a failed driving test).
export function Statusbar({ steps, current, failed = false, label }) {
  const at = steps.findIndex((s) => s.key === current);
  return (
    <ol className="statusbar" aria-label={label}>
      {steps.map((s, i) => (
        <li
          key={s.key}
          className={i < at ? 'is-done' : i === at ? (failed ? 'is-current is-failed' : 'is-current') : undefined}
          aria-current={i === at ? 'step' : undefined}
        >
          {s.label}
        </li>
      ))}
    </ol>
  );
}

// Answers of recent requests, by the `key` a page passes to useAsync. Coming
// back to a page shows the last answer at once while a fresh one loads.
// Cleared whenever someone signs in or out (auth.jsx), so a shared front-desk
// computer never shows one person's data to the next.
const cache = new Map();
const CACHE_LIMIT = 60;

export function clearAsyncCache() {
  cache.clear();
}

// Loads data and gives back { data, error, loading, reload }.
// fn receives an AbortSignal; pass it on (api.get(path, params, { signal })) and
// a request that is no longer needed is cancelled: the user typed another
// letter, picked another day, or left the page. Whether or not fn uses it, a
// response that arrives after a newer request started is ignored, so a slow old
// answer can never overwrite a newer one on screen.
// The returned object keeps its identity until something changes, so it can be
// passed to memoised components without re-rendering them.
// options.key: remember the answer under this key (see the cache above).
export function useAsync(fn, deps = [], { key } = {}) {
  const [state, setState] = useState(() => {
    const hit = key != null && cache.has(key);
    return { loading: true, data: hit ? cache.get(key) : null, error: null };
  });
  const latest = useRef(null);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const run = useCallback(() => {
    latest.current?.abort();
    const controller = new AbortController();
    latest.current = controller;
    const isLatest = () => latest.current === controller && !controller.signal.aborted;
    setState((s) => (s.loading ? s : { ...s, loading: true }));
    return new Promise((resolve) => resolve(fn(controller.signal))).then(
      (data) => {
        if (!isLatest()) return;
        if (key != null) {
          cache.delete(key);
          cache.set(key, data);
          if (cache.size > CACHE_LIMIT) cache.delete(cache.keys().next().value);
        }
        setState({ loading: false, data, error: null });
      },
      (error) => isLatest() && setState({ loading: false, data: null, error })
    );
  }, [...deps, key]);
  useEffect(() => {
    run();
    return () => latest.current?.abort();
  }, [run]);
  return useMemo(() => ({ ...state, reload: run }), [state, run]);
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

// React.lazy with a preload() that starts the download early (when a menu
// entry is hovered, or while the browser is idle), so opening the page does
// not wait for the network. registry.js exposes it as route.preload.
// If the page's file is gone because a new version was deployed while this
// tab was open, the app reloads once to pick up the new files.
const STALE_CHUNK = /dynamically imported module|Importing a module script failed|error loading dynamically imported/i;
const RELOADED_AT = 'firstgear:reloaded-at';

export function reloadForNewVersion() {
  const last = Number(sessionStorage.getItem(RELOADED_AT) ?? 0);
  if (Date.now() - last < 10_000) return false; // just reloaded: show the error instead of looping
  sessionStorage.setItem(RELOADED_AT, String(Date.now()));
  window.location.reload();
  return true;
}

export function lazyPage(load) {
  let pending = null;
  const preload = () => {
    pending ??= load().catch((err) => {
      pending = null; // allow a retry later
      throw err;
    });
    return pending;
  };
  const Lazy = lazy(() =>
    preload().catch((err) => {
      if (STALE_CHUNK.test(err?.message ?? '') && reloadForNewVersion()) return new Promise(() => {});
      throw err;
    })
  );
  Lazy.preload = () => preload().catch(() => {});
  return Lazy;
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

export function Pagination({ page = 1, totalPages = 1, total = 0, pageSize = 20, onPage, onPageSize }) {
  if (total === 0 && page === 1) return null;
  const from = total === 0 ? 0 : (page - 1) * pageSize + 1;
  const to = Math.min(total, page * pageSize);
  return (
    <div className="pagination-bar">
      <span className="muted small">
        Showing {from}–{to} of {total}
      </span>
      <div className="row">
        {onPageSize && (
          <select
            aria-label="Rows per page"
            value={pageSize}
            onChange={(e) => onPageSize(Number(e.target.value))}
            className="pagination-size"
          >
            {[10, 15, 20, 50].map((n) => (
              <option key={n} value={n}>{n} / page</option>
            ))}
          </select>
        )}
        <Button variant="ghost" small disabled={page <= 1} onClick={() => onPage(page - 1)}>
          Prev
        </Button>
        <span className="small muted nowrap">
          Page {page} of {Math.max(1, totalPages)}
        </span>
        <Button variant="ghost" small disabled={page >= totalPages} onClick={() => onPage(page + 1)}>
          Next
        </Button>
      </div>
    </div>
  );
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
