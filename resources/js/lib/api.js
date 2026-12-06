const BASE = '/api/v1';
const TOKEN_KEY = 'opac_token';

// the sign in token lives in sessionStorage, so closing the window
// on a shared library pc signs the person out
export const session = {
  get token() { return sessionStorage.getItem(TOKEN_KEY); },
  set(token) { token ? sessionStorage.setItem(TOKEN_KEY, token) : sessionStorage.removeItem(TOKEN_KEY); },
};

let onExpired = () => {};
export function whenSessionExpires(fn) { onExpired = fn; }

function query(params = {}) {
  const clean = Object.fromEntries(Object.entries(params).filter(([, v]) => v !== '' && v !== null && v !== undefined && v !== false));
  const qs = new URLSearchParams(clean).toString();
  return qs ? `?${qs}` : '';
}

async function req(path, { method = 'GET', body, raw = false } = {}) {
  const headers = { Accept: 'application/json' };
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (session.token) headers.Authorization = `Bearer ${session.token}`;

  let res;
  try {
    res = await fetch(BASE + path, { method, headers, body: body !== undefined ? JSON.stringify(body) : undefined });
  } catch {
    throw new Error('Cannot reach the library server. Check that the OPAC app is running.');
  }

  if (raw && res.ok) return res;

  const text = await res.text();
  let data = {};
  try { data = text ? JSON.parse(text) : {}; } catch { data = { message: text || res.statusText }; }

  if (res.status === 401 && session.token && !path.startsWith('/auth/login')) {
    session.set(null);
    onExpired();
  }
  if (!res.ok) {
    const firstErrors = data.errors ? Object.values(data.errors).map((list) => list[0]) : [];
    const err = new Error(firstErrors.join(' ') || data.message || `Something went wrong (${res.status}).`);
    err.status = res.status;
    err.fields = data.errors || {};
    err.data = data;
    throw err;
  }
  return data;
}

export const setupApi = {
  status: () => req('/setup'),
  create: (d) => req('/setup', { method: 'POST', body: d }),
};
export const authApi = {
  login:    (d) => req('/auth/login', { method: 'POST', body: d }),
  register: (d) => req('/auth/register', { method: 'POST', body: d }),
  me:       () => req('/auth/me'),
  update:   (d) => req('/auth/me', { method: 'PUT', body: d }),
  password: (d) => req('/auth/password', { method: 'POST', body: d }),
  logout:   () => req('/auth/logout', { method: 'POST' }),
};
export const booksApi = {
  list:   (p) => req('/books' + query(p)),
  get:    (id) => req(`/books/${id}`),
  create: (d) => req('/books', { method: 'POST', body: d }),
  update: (id, d) => req(`/books/${id}`, { method: 'PUT', body: d }),
  delete: (id) => req(`/books/${id}`, { method: 'DELETE' }),
  markOut: (id) => req(`/books/${id}/manual-print-copy`, { method: 'POST' }),
  returnCopy: (id) => req(`/books/${id}/return-copy`, { method: 'POST' }),
};
export const authorsApi = {
  list:   (p) => req('/authors' + query(p)),
  get:    (id) => req(`/authors/${id}`),
  create: (d) => req('/authors', { method: 'POST', body: d }),
  update: (id, d) => req(`/authors/${id}`, { method: 'PUT', body: d }),
  delete: (id) => req(`/authors/${id}`, { method: 'DELETE' }),
};
export const subjectsApi = { list: () => req('/subjects') };
export const ratingsApi = {
  list:   (bookId, p) => req(`/books/${bookId}/ratings` + query(p)),
  rate:   (bookId, d) => req(`/books/${bookId}/rating`, { method: 'PUT', body: d }),
  unrate: (bookId) => req(`/books/${bookId}/rating`, { method: 'DELETE' }),
  remove: (ratingId) => req(`/ratings/${ratingId}`, { method: 'DELETE' }),
};
export const favoritesApi = {
  list:   (p) => req('/my/favorites' + query(p)),
  add:    (bookId) => req(`/books/${bookId}/favorite`, { method: 'POST' }),
  remove: (bookId) => req(`/books/${bookId}/favorite`, { method: 'DELETE' }),
};
export const isbnApi = { lookup: (isbn, fresh = false) => req(`/isbn/${encodeURIComponent(isbn)}${fresh ? '?fresh=1' : ''}`) };
export const slipsApi = {
  list:     (p) => req('/print-transactions' + query(p)),
  mine:     (p) => req('/my/print-slips' + query(p)),
  create:   (bookId, d) => req(`/books/${bookId}/print-slip`, { method: 'POST', body: d }),
  returned: (id) => req(`/print-transactions/${id}/return`, { method: 'POST' }),
  exportCsv: async (p) => {
    const res = await req('/print-transactions/export' + query(p), { raw: true });
    return res.blob();
  },
};
export const statsApi = { get: () => req('/stats') };
export const settingsApi = {
  get:    () => req('/settings'),
  update: (d) => req('/settings', { method: 'PUT', body: d }),
};
export const usersApi = {
  list:   (p) => req('/users' + query(p)),
  create: (d) => req('/users', { method: 'POST', body: d }),
  update: (id, d) => req(`/users/${id}`, { method: 'PUT', body: d }),
  delete: (id) => req(`/users/${id}`, { method: 'DELETE' }),
};
