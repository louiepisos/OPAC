import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { authorNames, coverColor, coverUrl } from '../lib/util';

/* ---------- icons (simple 24px line icons) ---------- */
const PATHS = {
  search: <><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></>,
  book: <><path d="M4 19.5V5a2 2 0 0 1 2-2h13v16H6.5A2.5 2.5 0 0 0 4 21.5v-2z" /><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H19" /></>,
  library: <><path d="M4 4v16M8 4v16" /><path d="m13 5 3.5-1 4 16-3.5 1z" /></>,
  dashboard: <><rect x="3" y="3" width="7" height="9" rx="1.5" /><rect x="14" y="3" width="7" height="5" rx="1.5" /><rect x="14" y="12" width="7" height="9" rx="1.5" /><rect x="3" y="16" width="7" height="5" rx="1.5" /></>,
  slip: <><path d="M6 2h12v20l-3-2-3 2-3-2-3 2z" /><path d="M9 7h6M9 11h6M9 15h4" /></>,
  printer: <><path d="M6 9V3h12v6" /><rect x="3" y="9" width="18" height="8" rx="2" /><path d="M6 14h12v7H6z" /></>,
  users: <><circle cx="9" cy="8" r="3.5" /><path d="M2.5 20a6.5 6.5 0 0 1 13 0" /><path d="M16 4.5a3.5 3.5 0 0 1 0 7M18.5 14.5A6.5 6.5 0 0 1 21.5 20" /></>,
  user: <><circle cx="12" cy="8" r="4" /><path d="M4 21a8 8 0 0 1 16 0" /></>,
  pen: <><path d="M12 20h9" /><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z" /></>,
  settings: <><circle cx="12" cy="12" r="3" /><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z" /></>,
  logout: <><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" /><path d="m16 17 5-5-5-5M21 12H9" /></>,
  login: <><path d="M15 3h4a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-4" /><path d="m10 17 5-5-5-5M15 12H3" /></>,
  plus: <path d="M12 5v14M5 12h14" />,
  edit: <><path d="M11 4H5a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2h13a2 2 0 0 0 2-2v-6" /><path d="M18.5 2.5a2.1 2.1 0 0 1 3 3L12 15l-4 1 1-4z" /></>,
  trash: <><path d="M3 6h18M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6" /></>,
  x: <path d="M18 6 6 18M6 6l12 12" />,
  check: <path d="M20 6 9 17l-5-5" />,
  checkCircle: <><circle cx="12" cy="12" r="9" /><path d="m8 12 3 3 5-6" /></>,
  alert: <><circle cx="12" cy="12" r="9" /><path d="M12 8v5M12 16.5v.5" /></>,
  info: <><circle cx="12" cy="12" r="9" /><path d="M12 11v6M12 7.5v.5" /></>,
  left: <path d="m15 18-6-6 6-6" />,
  right: <path d="m9 18 6-6-6-6" />,
  download: <><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" /><path d="m7 10 5 5 5-5M12 15V3" /></>,
  undo: <><path d="M9 14 4 9l5-5" /><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11" /></>,
  scan: <><path d="M3 7V5a2 2 0 0 1 2-2h2M17 3h2a2 2 0 0 1 2 2v2M21 17v2a2 2 0 0 1-2 2h-2M7 21H5a2 2 0 0 1-2-2v-2" /><path d="M7 8v8M10 8v8M13 8v8M17 8v8" /></>,
  mapPin: <><path d="M12 21s-7-6.2-7-11.5a7 7 0 0 1 14 0C19 14.8 12 21 12 21z" /><circle cx="12" cy="9.5" r="2.5" /></>,
  wifi: <><path d="M5 12.5a10 10 0 0 1 14 0M8.5 16a5 5 0 0 1 7 0" /><path d="M2 9a15 15 0 0 1 20 0" /><circle cx="12" cy="19.5" r=".8" /></>,
  database: <><ellipse cx="12" cy="5" rx="8" ry="3" /><path d="M4 5v14c0 1.7 3.6 3 8 3s8-1.3 8-3V5M4 12c0 1.7 3.6 3 8 3s8-1.3 8-3" /></>,
  external: <><path d="M15 3h6v6M10 14 21 3" /><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6" /></>,
  calendar: <><rect x="3" y="4" width="18" height="18" rx="2" /><path d="M16 2v4M8 2v4M3 10h18" /></>,
  layers: <><path d="m12 2 10 5-10 5L2 7z" /><path d="m2 17 10 5 10-5M2 12l10 5 10-5" /></>,
  sparkle: <path d="M12 3v4M12 17v4M3 12h4M17 12h4M6 6l2.5 2.5M15.5 15.5 18 18M6 18l2.5-2.5M15.5 8.5 18 6" />,
  key: <><circle cx="8" cy="15" r="4" /><path d="m10.8 12.2 9.2-9.2M17 6l3 3M14 9l2 2" /></>,
  refresh: <><path d="M21 12a9 9 0 1 1-2.6-6.4L21 8" /><path d="M21 3v5h-5" /></>,
  monitor: <><rect x="2" y="3" width="20" height="14" rx="2" /><path d="M8 21h8M12 17v4" /></>,
  folder: <path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />,
  eye: <><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z" /><circle cx="12" cy="12" r="3" /></>,
  heart: <path d="M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.6l-1-1a5.5 5.5 0 0 0-7.8 7.8l1 1L12 21l7.8-7.6 1-1a5.5 5.5 0 0 0 0-7.8z" />,
  star: <path d="m12 2.5 2.9 6 6.6.9-4.8 4.6 1.2 6.5L12 17.4l-5.9 3.1 1.2-6.5-4.8-4.6 6.6-.9z" />,
  history: <><path d="M3 12a9 9 0 1 0 3-6.7L3 8" /><path d="M3 3v5h5M12 7v5l3 2" /></>,
};

const STAR_PATH = 'm12 2.5 2.9 6 6.6.9-4.8 4.6 1.2 6.5L12 17.4l-5.9 3.1 1.2-6.5-4.8-4.6 6.6-.9z';

/* ---------- stars: show a rating (can be 3.5) ---------- */
export function RatingStars({ value = 0, size = 15 }) {
  const pct = Math.max(0, Math.min(100, (Number(value) / 5) * 100));
  const row = (cls) => (
    <span className={cls}>
      {[0, 1, 2, 3, 4].map((i) => (
        <svg key={i} viewBox="0 0 24 24" width={size} height={size} aria-hidden="true"><path d={STAR_PATH} /></svg>
      ))}
    </span>
  );
  return (
    <span className="rstars" role="img" aria-label={`${Number(value).toFixed(1)} out of 5 stars`}>
      {row('rstars-bg')}
      <span className="rstars-fg" style={{ width: `${pct}%` }}>{row('')}</span>
    </span>
  );
}

// a small "★ 4.5 (12)" for book cards and lists
export function RatingBadge({ book }) {
  const count = Number(book?.ratings_count || 0);
  if (!count) return null;
  return (
    <span className="rating-badge" title={`${count} rating${count === 1 ? '' : 's'}`}>
      <svg viewBox="0 0 24 24" width="13" height="13" aria-hidden="true"><path d={STAR_PATH} /></svg>
      {Number(book.ratings_avg_rating || 0).toFixed(1)}<small>({count})</small>
    </span>
  );
}

/* ---------- stars: pick a rating ---------- */
const STAR_WORDS = ['', 'Did not like it', 'It was okay', 'Liked it', 'Really liked it', 'Loved it'];
export function StarPicker({ value = 0, onChange, size = 30 }) {
  const [hover, setHover] = useState(0);
  const shown = hover || value;
  return (
    <div className="star-picker">
      <div role="radiogroup" aria-label="Your rating" onMouseLeave={() => setHover(0)}>
        {[1, 2, 3, 4, 5].map((n) => (
          <button
            key={n} type="button" role="radio" aria-checked={value === n} aria-label={`${n} star${n === 1 ? '' : 's'}`}
            className={n <= shown ? 'on' : ''} onMouseEnter={() => setHover(n)} onClick={() => onChange(n)}
          >
            <svg viewBox="0 0 24 24" width={size} height={size} aria-hidden="true"><path d={STAR_PATH} /></svg>
          </button>
        ))}
      </div>
      <span className="star-word">{STAR_WORDS[shown] || 'Tap a star'}</span>
    </div>
  );
}

export function Icon({ name, size, ...rest }) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" {...rest}>
      {PATHS[name] || null}
    </svg>
  );
}

/* ---------- brand ---------- */
export function LogoTile({ size = 40 }) {
  return (
    <span className="logo-tile" style={{ width: size, height: size }}>
      <img src="/images/ustp-logo.png" alt="USTP" />
    </span>
  );
}

// the dotted lattice from the ustp mark, drawn as background art
export function Stars({ className = 'stars', color = '#FDB416' }) {
  const { dots, lines } = useMemo(() => {
    const pts = [];
    const rows = 9, cols = 12;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const x = 40 + c * 44 + (r % 2) * 22;
        const y = 40 + r * 38 + Math.sin(c / 2.2) * 18;
        const keep = c > r * 0.7 + 1 || (r > 5 && c > 6);
        if (keep && (r * 7 + c * 3) % 11 !== 0) pts.push({ x, y, r, c, k: `${r}-${c}` });
      }
    }
    const byKey = Object.fromEntries(pts.map((p) => [p.k, p]));
    const ls = [];
    pts.forEach((p) => {
      const n1 = byKey[`${p.r}-${p.c + 1}`];
      const n2 = byKey[`${p.r + 1}-${p.c + (p.r % 2)}`];
      if (n1 && (p.r + p.c) % 3 !== 0) ls.push([p, n1]);
      if (n2) ls.push([p, n2]);
    });
    return { dots: pts, lines: ls };
  }, []);
  return (
    <svg className={className} viewBox="0 0 600 400" aria-hidden="true">
      {lines.map(([a, b], i) => (
        <line key={i} x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke={color} strokeOpacity={0.18 + (a.c / 40)} strokeWidth="1.2" />
      ))}
      {dots.map((p) => (
        <circle key={p.k} cx={p.x} cy={p.y} r={3 + ((p.r + p.c) % 3)} fill={color} fillOpacity={0.35 + (p.c / 24)} />
      ))}
    </svg>
  );
}

/* ---------- small pieces ---------- */
export function Spinner({ label }) {
  return <div className="loading"><div className="spinner" />{label && <span>{label}</span>}</div>;
}

export function Empty({ icon = 'book', title, children }) {
  return (
    <div className="empty">
      <Icon name={icon} />
      {title && <b>{title}</b>}
      {children && <div>{children}</div>}
    </div>
  );
}

export function Alert({ kind = 'error', children }) {
  if (!children) return null;
  const icon = kind === 'ok' ? 'checkCircle' : kind === 'info' ? 'info' : 'alert';
  return <div className={`alert alert-${kind}`} role={kind === 'error' ? 'alert' : 'status'}><Icon name={icon} /><div>{children}</div></div>;
}

export function Field({ label, hint, children, className = '' }) {
  return (
    <div className={`field ${className}`}>
      {label && <label>{label}</label>}
      {children}
      {hint && <div className="hint">{hint}</div>}
    </div>
  );
}

export function Pager({ meta, onPage }) {
  if (!meta || !meta.last_page || meta.last_page <= 1) {
    return meta?.total ? <div className="pager"><span>{meta.total} total</span></div> : null;
  }
  const page = meta.current_page;
  return (
    <div className="pager">
      <span>{meta.from}–{meta.to} of {meta.total}</span>
      <div className="row">
        <button className="btn btn-sm" disabled={page <= 1} onClick={() => onPage(page - 1)}><Icon name="left" />Previous</button>
        <span>Page {page} of {meta.last_page}</span>
        <button className="btn btn-sm" disabled={page >= meta.last_page} onClick={() => onPage(page + 1)}>Next<Icon name="right" /></button>
      </div>
    </div>
  );
}

export function Availability({ available, total }) {
  if (!total) return <span className="badge">No copies yet</span>;
  if (available > 0) return <span className="badge badge-green"><span className="dot" />{available} of {total} on shelf</span>;
  return <span className="badge badge-red"><span className="dot" />All {total} out</span>;
}

/* ---------- covers ---------- */
export function BookCover({ book, width, className = '' }) {
  const url = coverUrl(book);
  const [failed, setFailed] = useState(false);
  useEffect(() => setFailed(false), [url]);
  const showImage = url && !failed;
  return (
    <div className={`cover ${className}`} style={width ? { width } : undefined}>
      {showImage ? (
        <img src={url} alt="" loading="lazy" onError={() => setFailed(true)} onLoad={(e) => { if (e.currentTarget.naturalWidth < 5) setFailed(true); }} />
      ) : (
        <div className="cover-fake" style={{ background: `linear-gradient(160deg, ${coverColor(book?.title)} 0%, #0E0D2B 140%)` }}>
          <div>
            <div className="ct">{book?.title || 'Untitled'}</div>
            <div className="rule" />
          </div>
          <div className="ca">{authorNames(book) || ' '}</div>
        </div>
      )}
    </div>
  );
}

/* ---------- modal + drawer ---------- */
function useEscape(onClose) {
  useEffect(() => {
    const h = (e) => { if (e.key === 'Escape') onClose?.(); };
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, [onClose]);
}

export function Modal({ title, subtitle, onClose, children, footer, wide = false }) {
  useEscape(onClose);
  return createPortal(
    <div className="overlay" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose?.(); }}>
      <div className={`modal ${wide ? 'modal-wide' : ''}`} role="dialog" aria-modal="true" aria-label={title}>
        <div className="modal-head">
          <div className="grow">
            <h2>{title}</h2>
            {subtitle && <p>{subtitle}</p>}
          </div>
          <button className="icon-btn" onClick={onClose} aria-label="Close"><Icon name="x" /></button>
        </div>
        <div className="modal-body">{children}</div>
        {footer && <div className="modal-foot">{footer}</div>}
      </div>
    </div>,
    document.body
  );
}

export function Drawer({ onClose, children, footer, label = 'Details' }) {
  useEscape(onClose);
  return createPortal(
    <div className="overlay drawer-overlay" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose?.(); }}>
      <aside className="drawer" role="dialog" aria-modal="true" aria-label={label}>
        <div className="row" style={{ padding: '12px 14px 0', justifyContent: 'flex-end' }}>
          <button className="icon-btn" onClick={onClose} aria-label="Close"><Icon name="x" /></button>
        </div>
        <div className="drawer-body">{children}</div>
        {footer && <div className="drawer-foot">{footer}</div>}
      </aside>
    </div>,
    document.body
  );
}

/* ---------- toasts + confirm, shared through context ---------- */
const UiContext = createContext(null);

export function UiProvider({ children }) {
  const [toasts, setToasts] = useState([]);
  const [ask, setAsk] = useState(null);
  const idRef = useRef(0);

  const toast = useCallback((message, kind = 'ok') => {
    const id = ++idRef.current;
    setToasts((t) => [...t, { id, message, kind }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), kind === 'error' ? 6000 : 3800);
  }, []);

  const confirm = useCallback((opts) => new Promise((resolve) => {
    setAsk({ ...opts, resolve });
  }), []);

  const value = useMemo(() => ({ toast, confirm }), [toast, confirm]);

  return (
    <UiContext.Provider value={value}>
      {children}
      {createPortal(
        <div className="toasts" aria-live="polite">
          {toasts.map((t) => (
            <div key={t.id} className={`toast ${t.kind}`}>
              <Icon name={t.kind === 'error' ? 'alert' : 'checkCircle'} />
              <div>{t.message}</div>
            </div>
          ))}
        </div>,
        document.body
      )}
      {ask && (
        <Modal
          title={ask.title}
          onClose={() => { ask.resolve(false); setAsk(null); }}
          footer={<>
            <button className="btn" onClick={() => { ask.resolve(false); setAsk(null); }}>Cancel</button>
            <button className={`btn ${ask.danger ? 'btn-danger' : 'btn-primary'}`} autoFocus onClick={() => { ask.resolve(true); setAsk(null); }}>
              {ask.confirmLabel || 'Continue'}
            </button>
          </>}
        >
          <p style={{ color: 'var(--ink-2)' }}>{ask.message}</p>
        </Modal>
      )}
    </UiContext.Provider>
  );
}

export function useUi() {
  return useContext(UiContext);
}
