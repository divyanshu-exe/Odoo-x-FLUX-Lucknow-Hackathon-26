const TOKEN_KEY = 'firstgear_token';

export function getAuthToken() {
  return localStorage.getItem(TOKEN_KEY);
}

export function setAuthToken(token) {
  if (token) localStorage.setItem(TOKEN_KEY, token);
  else localStorage.removeItem(TOKEN_KEY);
}

export function clearAuthToken() {
  localStorage.removeItem(TOKEN_KEY);
}

// Thin fetch wrapper. Server errors come back as { error, fields } and are
// thrown as an Error with .fields, so forms can show messages next to inputs.
async function request(method, path, body) {
  const token = getAuthToken();
  const headers = {};
  if (body) headers['Content-Type'] = 'application/json';
  if (token) headers.Authorization = `Bearer ${token}`;

  const res = await fetch(`/api${path}`, {
    method,
    headers: Object.keys(headers).length ? headers : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => null);
  if (!res.ok) {
    if (res.status === 401 && path !== '/auth/login') {
      clearAuthToken();
      window.dispatchEvent(new Event('firstgear:unauthorized'));
    }
    const err = new Error(data?.error ?? `Request failed (${res.status})`);
    err.status = res.status;
    err.fields = data?.fields ?? {};
    err.details = data?.details;
    throw err;
  }
  return data;
}

function withQuery(path, params) {
  if (!params) return path;
  const clean = Object.entries(params).filter(([, v]) => v !== undefined && v !== null && v !== '');
  return clean.length ? `${path}?${new URLSearchParams(clean)}` : path;
}

export const api = {
  get: (path, params) => request('GET', withQuery(path, params)),
  post: (path, body) => request('POST', path, body ?? {}),
  put: (path, body) => request('PUT', path, body ?? {}),
  patch: (path, body) => request('PATCH', path, body ?? {}),
};
