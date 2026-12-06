import React, { useEffect, useRef, useState } from 'react';
import { booksApi, ratingsApi, subjectsApi } from '../../lib/api';
import { authorNames, counts, initials, relativeDay, shelfOf } from '../../lib/util';
import { Alert, Availability, BookCover, Drawer, Empty, Icon, RatingStars, Spinner, StarPicker, Stars, useUi } from '../../components/ui';
import BookCard, { useFavorite } from '../../components/BookCard';
import SlipDialog from '../../components/SlipDialog';

const PER_PAGE = 24;

export const isStudent = (user) => Boolean(user && user.role !== 'admin');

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
    const [sortBy, dir] = {
      newest: ['created_at', 'desc'], year: ['publication_year', 'desc'], rating: ['rating', 'desc'],
    }[sort] || ['title', 'asc'];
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
  }, [q, subject, onlyAvailable, sort, user?.id]);

  function updateBook(next) {
    if (!next) return;
    setBooks((list) => list.map((b) => (b.book_id === next.book_id ? { ...b, ...next } : b)));
  }

  const heading = q.trim()
    ? `Results for “${q.trim()}”`
    : subject ? subject.subject_name : sort === 'rating' ? 'Top rated books' : 'All books';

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
            <option value="rating">Top rated</option>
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
          {books.map((b) => (
            <BookCard key={b.book_id} book={b} onOpen={setOpenId} canFavorite={isStudent(user)} onChanged={updateBook} />
          ))}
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

  function patch(next) {
    setBook((b) => (b ? { ...b, ...next } : b));
    onChanged?.(next);
  }
  const toggleFavorite = useFavorite(patch);

  const c = counts(book);
  const guestAllowed = settings?.allow_guest_slips !== '0';
  const mode = deskMode ? 'desk' : user ? 'student' : 'guest';
  const fav = Number(book?.is_favorite) > 0;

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
          {isStudent(user) && !deskMode && (
            <button className={`btn btn-lg ${fav ? 'fav-on' : ''}`} onClick={() => toggleFavorite(book)} aria-pressed={fav}>
              <Icon name="heart" />{fav ? 'In favorites' : 'Favorite'}
            </button>
          )}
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
                {Number(book.ratings_count) > 0 && (
                  <div className="copies-line">
                    <RatingStars value={book.ratings_avg_rating} />
                    <span className="muted" style={{ fontSize: 13 }}>{Number(book.ratings_avg_rating).toFixed(1)} · {book.ratings_count} rating{Number(book.ratings_count) === 1 ? '' : 's'}</span>
                  </div>
                )}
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
            <Reviews book={book} user={user} deskMode={deskMode} onSummary={patch} onNeedSignIn={onNeedSignIn} />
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
          onDone={(next) => { if (next) patch(next); }}
        />
      )}
    </>
  );
}

// stars and short reviews from students
function Reviews({ book, user, deskMode, onSummary, onNeedSignIn }) {
  const [list, setList] = useState(null);
  const [stars, setStars] = useState(book.my_rating || 0);
  const [text, setText] = useState(book.my_review || '');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const { toast, confirm } = useUi();
  const canRate = isStudent(user) && !deskMode;
  const count = Number(book.ratings_count || 0);

  function load(page = 1) {
    ratingsApi.list(book.book_id, { page, per_page: 5 })
      .then((r) => setList((prev) => (page === 1 || !prev ? r : { ...r, data: [...prev.data, ...r.data] })))
      .catch(() => setList({ data: [], total: 0 }));
  }
  useEffect(() => { load(1); }, [book.book_id]);

  async function save() {
    if (!stars) { setError('Pick from 1 to 5 stars first.'); return; }
    setSaving(true); setError('');
    try {
      const summary = await ratingsApi.rate(book.book_id, { rating: stars, review: text.trim() || null });
      onSummary(summary);
      load(1);
      toast(book.my_rating ? 'Your rating was updated.' : 'Thanks for rating this book!');
    } catch (e) {
      setError(e.message);
    } finally {
      setSaving(false);
    }
  }

  async function removeMine() {
    const summary = await ratingsApi.unrate(book.book_id);
    onSummary(summary);
    setStars(0); setText('');
    load(1);
    toast('Your rating was removed.');
  }

  async function removeReview(r) {
    const ok = await confirm({ title: 'Remove this review?', message: `The rating and review by ${r.name} will be deleted.`, confirmLabel: 'Remove review', danger: true });
    if (!ok) return;
    try {
      onSummary(await ratingsApi.remove(r.rating_id));
      load(1);
      toast('Review removed.');
    } catch (e) { toast(e.message, 'error'); }
  }

  return (
    <section className="reviews">
      <h3>Ratings & reviews</h3>
      <div className="rating-summary">
        <span className="big">{count ? Number(book.ratings_avg_rating).toFixed(1) : '–'}</span>
        <div>
          <RatingStars value={book.ratings_avg_rating || 0} size={18} />
          <div className="muted" style={{ fontSize: 13, marginTop: 4 }}>{count ? `${count} student rating${count === 1 ? '' : 's'}` : 'No ratings yet'}</div>
        </div>
      </div>

      {canRate && (
        <div className="my-rating">
          <span className="lbl">{book.my_rating ? 'Your rating' : 'Rate this book'}</span>
          <StarPicker value={stars} onChange={(n) => { setStars(n); setError(''); }} />
          <textarea className="input" rows={3} maxLength={500} value={text} onChange={(e) => setText(e.target.value)} placeholder="Say what you liked or didn't (optional)" />
          <Alert>{error}</Alert>
          <div className="row">
            <button className="btn btn-primary btn-sm" onClick={save} disabled={saving}><Icon name="check" />{saving ? 'Saving…' : book.my_rating ? 'Update rating' : 'Post rating'}</button>
            {book.my_rating && <button className="btn btn-sm btn-ghost" onClick={removeMine}>Remove my rating</button>}
          </div>
        </div>
      )}
      {!user && !deskMode && (
        <div className="my-rating">
          <span className="lbl">Read this book?</span>
          <div className="muted" style={{ fontSize: 13.5 }}>Sign in to rate it and save it to your favorites.</div>
          <div><button className="btn btn-sm" onClick={onNeedSignIn}><Icon name="login" />Sign in</button></div>
        </div>
      )}

      {list && list.data.length > 0 && (
        <div style={{ marginTop: 8 }}>
          {list.data.map((r) => (
            <div key={r.rating_id} className="review">
              <div className="review-head">
                <span className="avatar">{initials(r.name)}</span>
                <div className="grow">
                  <b>{r.name}{r.mine && <span> · you</span>}</b>
                  <div><span>{[r.course, relativeDay(r.updated_at)].filter(Boolean).join(' · ')}</span></div>
                </div>
                <RatingStars value={r.rating} size={14} />
                {deskMode && <button className="icon-btn" onClick={() => removeReview(r)} title="Remove review" aria-label="Remove review"><Icon name="trash" /></button>}
              </div>
              {r.review && <p>{r.review}</p>}
            </div>
          ))}
          {list.current_page < list.last_page && (
            <button className="btn btn-sm btn-ghost" onClick={() => load(list.current_page + 1)}>More reviews</button>
          )}
        </div>
      )}
    </section>
  );
}
