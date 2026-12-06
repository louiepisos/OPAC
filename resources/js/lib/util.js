export function initials(name) {
  return String(name || '?').split(/\s+/).filter(Boolean).map((p) => p[0]).join('').slice(0, 2).toUpperCase();
}

export function authorNames(book) {
  return (book?.authors || []).map((a) => a.name).join(', ');
}

export function normalizeIsbn(value) {
  return String(value || '').replace(/[^0-9Xx]/g, '').toUpperCase();
}

// true when a 10 or 13 digit isbn has the right check digit (so it's not a typo)
export function isValidIsbn(value) {
  const s = normalizeIsbn(value);
  if (/^\d{9}[\dX]$/.test(s)) {
    const sum = [...s].reduce((acc, ch, i) => acc + (ch === 'X' ? 10 : Number(ch)) * (10 - i), 0);
    return sum % 11 === 0;
  }
  if (/^\d{13}$/.test(s)) {
    const sum = [...s.slice(0, 12)].reduce((acc, ch, i) => acc + Number(ch) * (i % 2 ? 3 : 1), 0);
    return (10 - (sum % 10)) % 10 === Number(s[12]);
  }
  return false;
}

export const nameKey = (name) => String(name || '').toLowerCase().replace(/[^a-z]/g, '');

export function shelfOf(book) {
  if (!book) return '';
  if (book.shelf_location) return book.shelf_location;
  return (book.copies || []).find((c) => c.location)?.location || '';
}

export function counts(book) {
  const total = book?.total_copies_count ?? book?.copies?.length ?? 0;
  const available = book?.available_copies_count ?? (book?.copies || []).filter((c) => c.status === 'Available').length;
  const out = book?.borrowed_copies_count ?? (book?.copies || []).filter((c) => c.status === 'Checked Out').length;
  return { total, available, out };
}

export function formatDate(value, withTime = true) {
  if (!value) return '';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleString('en-PH', withTime
    ? { month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' }
    : { month: 'short', day: 'numeric', year: 'numeric' });
}

export function relativeDay(value) {
  if (!value) return '';
  const d = new Date(value);
  const today = new Date();
  const days = Math.round((new Date(today.toDateString()) - new Date(d.toDateString())) / 86400000);
  if (days === 0) return `Today, ${d.toLocaleTimeString('en-PH', { hour: 'numeric', minute: '2-digit' })}`;
  if (days === 1) return 'Yesterday';
  if (days < 7) return `${days} days ago`;
  return formatDate(value, false);
}

export function listFromText(text) {
  return String(text || '').split(',').map((s) => s.trim()).filter(Boolean);
}

// a steady color per title for the made-up covers
const COVER_COLORS = ['#1D1B52', '#2A4D69', '#5B2333', '#264E36', '#4B3F72', '#7A4419', '#16425B', '#3D2C5E', '#6B2737', '#2F4858'];
export function coverColor(seed) {
  let h = 0;
  for (const ch of String(seed || '')) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return COVER_COLORS[h % COVER_COLORS.length];
}

export function coverUrl(book) {
  const url = String(book?.cover_image_url || '').trim();
  if (url) return url;
  const isbn = normalizeIsbn(book?.isbn);
  return isbn.length >= 10 ? `https://covers.openlibrary.org/b/isbn/${isbn}-M.jpg?default=false` : '';
}

export function courseList(settings) {
  return listFromText(settings?.courses || '');
}
