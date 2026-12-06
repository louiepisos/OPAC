import React, { useEffect, useRef, useState } from 'react';
import { booksApi, subjectsApi } from '../../lib/api';
import { authorNames, counts, shelfOf } from '../../lib/util';
import { Availability, BookCover, Drawer, Empty, Icon, Spinner, Stars, useUi } from '../../components/ui';
import SlipDialog from '../../components/SlipDialog';

const PER_PAGE = 24;

export default function Catalog({ user, settings, onNeedSignIn, resetKey }) {
  const [q, setQ] = useState('');
  const [subject, setSubject] = useState(null);
  const [onlyAvailable, setOnlyAvailable] = useState(false);
  const [sort, setSort] = useState('title');
  const [books, setBooks] = useState([]);
  const [meta, setMeta] = useState(null);
  const [subjects, setSubjects] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [openId, setOpenId] = useState(null);
  const reqId = useRef(0);

  // kiosk idle reset clears the search
  useEffect(() => { setQ(''); setSubject(null); setOnlyAvailable(false); setOpenId(null); }, [resetKey]);

  useEffect(() => {
    subjectsApi.list().then((list) => setSubjects(list.filter((s) => s.books_count > 0))).catch(() => {});
  }, []);

  function load(page = 1) {
    const id = ++reqId.current;
    setLoading(true);
    setError('');
    const [sortBy, dir] = sort === 'newest' ? ['created_at', 'desc'] : sort === 'year' ? ['publication_year', 'desc'] : ['title', 'asc'];
    booksApi.list({ q: q.trim(), subject_id: subject?.subject_id, available: onlyAvailable ? 1 : '', sort: sortBy, dir, per_page: PER_PAGE, page })
      .then((r) => {
        if (id !== reqId.current) return;
        setBooks((prev) => (page === 1 ? r.data : [...prev, ...r.data]));
        setMeta(r);
      })
      .catch((e) => id === reqId.current && setError(e.message))
      .finally(() => id === reqId.current && setLoading(false));
  }

  useEffect(() => {
    const t = setTimeout(() => load(1), q ? 280 : 0);
    return () => clearTimeout(t);
  }, [q, subject, onlyAvailable, sort]);

  function updateBook(next) {
    if (!next) return;
    setBooks((list) => list.map((b) => (b.book_id === next.book_id ? { ...b, ...next } : b)));
  }

  const heading = q.trim()
    ? `Results for “${q.trim()}”`
    : subject ? subject.subject_name : 'All books';

  return (
    <div className="scroll">
      <section className="hero">
        <Stars />
        <div className="hero-inner">
          <h1>{user ? `Hello, ${user.name.split(' ')[0]}. What are you looking for?` : 'What are you looking for today?'}</h1>
          <p>Search the {settings?.library_name || 'library'} collection by title, author, subject, ISBN or call number.</p>
          <form className="searchbox" onSubmit={(e) => { e.preventDefault(); load(1); }} role="search">
            <Icon name="search" />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Try “database systems” or “Rizal”" aria-label="Search the catalog" autoFocus />
            {q && <button type="button" className="icon-btn" onClick={() => setQ('')} aria-label="Clear search"><Icon name="x" /></button>}
            <button className="btn btn-gold">Search</button>
          </form>
          {meta && !q && !subject && (
            <div className="hero-meta">
              <span><b>{meta.total}</b> titles in the catalog</span>
              <span><b>{subjects.length}</b> subjects</span>
            </div>
          )}
        </div>
      </section>

      <div className="catalog">
        <div className="card filters">
          <div className="chips" role="list">
            <button className={`chip ${!subject ? 'on' : ''}`} onClick={() => setSubject(null)}>All subjects</button>
            {subjects.map((s) => (
              <button key={s.subject_id} className={`chip ${subject?.subject_id === s.subject_id ? 'on' : ''}`} onClick={() => setSubject(subject?.subject_id === s.subject_id ? null : s)}>
                {s.subject_name} <small>{s.books_count}</small>
              </button>
            ))}
          </div>
          <label className="check nowrap"><input type="checkbox" checked={onlyAvailable} onChange={(e) => setOnlyAvailable(e.target.checked)} />On the shelf now</label>
          <select className="input" style={{ width: 150, height: 34 }} value={sort} onChange={(e) => setSort(e.target.value)} aria-label="Sort">
            <option value="title">Title A–Z</option>
            <option value="newest">Newly added</option>
            <option value="year">Newest edition</option>
          </select>
        </div>

        <div className="results-head">
          <h2>{heading}</h2>
          {meta && <span>{meta.total} {meta.total === 1 ? 'book' : 'books'}</span>}
        </div>

        {error && <Empty icon="alert" title="Could not load the catalog">{error}</Empty>}
        {!error && books.length === 0 && loading && <Spinner label="Searching the shelves…" />}
        {!error && !loading && books.length === 0 && (
          <Empty icon="search" title="No books match that search">Try fewer words, another spelling, or clear the filters.</Empty>
        )}

        <div className="book-grid">
          {books.map((b) => {
            const c = counts(b);
            return (
              <button key={b.book_id} className="book-card" onClick={() => setOpenId(b.book_id)}>
                <BookCover book={b} />
                <div>
                  <div className="bt clamp-2">{b.title}</div>
                  <div className="ba ellipsis">{authorNames(b) || 'Unknown author'}</div>
                  <div className="bm"><Availability available={c.available} total={c.total} /></div>
                </div>
              </button>
            );
          })}
        </div>

        {meta && meta.current_page < meta.last_page && (
          <div style={{ textAlign: 'center', marginTop: 28 }}>
            <button className="btn btn-lg" disabled={loading} onClick={() => load(meta.current_page + 1)}>{loading ? 'Loading…' : 'Show more books'}</button>
          </div>
        )}
      </div>

      {openId && (
        <BookDetail
          id={openId}
          user={user}
          settings={settings}
          onClose={() => setOpenId(null)}
          onChanged={updateBook}
          onNeedSignIn={onNeedSignIn}
        />
      )}
    </div>
  );
}

export function BookDetail({ id, user, settings, onClose, onChanged, onNeedSignIn, deskMode = false, extraActions }) {
  const [book, setBook] = useState(null);
  const [error, setError] = useState('');
  const [asking, setAsking] = useState(false);
  const { toast } = useUi();

  useEffect(() => {
    setBook(null);
    booksApi.get(id).then(setBook).catch((e) => setError(e.message));
  }, [id]);

  const c = counts(book);
  const guestAllowed = settings?.allow_guest_slips !== '0';
  const mode = deskMode ? 'desk' : user ? 'student' : 'guest';

  function request() {
    if (!user && !guestAllowed && !deskMode) {
      toast('Please sign in first to request a slip.', 'error');
      onNeedSignIn?.();
      return;
    }
    setAsking(true);
  }

  const facts = book ? [
    ['Call number', book.call_number],
    ['ISBN', book.isbn],
    ['Publisher', book.publisher?.name],
    ['Year', book.publication_year],
    ['Edition', book.edition],
    ['Language', book.language],
    ['Format', book.format],
    ['Subjects', (book.subjects || []).map((s) => s.subject_name).join(', ')],
  ].filter(([, v]) => v) : [];

  return (
    <>
      <Drawer
        onClose={onClose}
        label="Book details"
        footer={book && <>
          {extraActions?.(book, setBook)}
          <button className="btn btn-gold btn-lg" disabled={c.available <= 0} onClick={request}>
            <Icon name="printer" />{c.available > 0 ? (deskMode ? 'Issue slip' : 'Request & print slip') : 'All copies are out'}
          </button>
        </>}
      >
        {error && <Empty icon="alert" title="Could not open this book">{error}</Empty>}
        {!book && !error && <Spinner />}
        {book && (
          <div className="page-in">
            <div className="detail-top">
              <BookCover book={book} />
              <div>
                <h2>{book.title}</h2>
                {book.subtitle && <div className="sub">{book.subtitle}</div>}
                <div className="by">{authorNames(book) || 'Unknown author'}</div>
                <div className="copies-line">
                  <Availability available={c.available} total={c.total} />
                  {c.out > 0 && <span className="badge badge-amber">{c.out} out on slips</span>}
                </div>
              </div>
            </div>
            {shelfOf(book) && (
              <div className="shelf-callout"><Icon name="mapPin" /><div>Shelf location<b>{shelfOf(book)}</b></div></div>
            )}
            {facts.length > 0 && (
              <dl className="facts">
                {facts.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}
              </dl>
            )}
            {book.description && <p className="desc">{book.description}</p>}
          </div>
        )}
      </Drawer>
      {asking && book && (
        <SlipDialog
          book={book}
          user={user}
          mode={mode}
          settings={settings}
          onClose={() => setAsking(false)}
          onDone={(next) => { if (next) { setBook((b) => ({ ...b, ...next })); onChanged?.(next); } }}
        />
      )}
    </>
  );
}
