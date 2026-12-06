import React, { useEffect, useMemo, useRef, useState } from 'react';
import { authorsApi, booksApi, isbnApi, subjectsApi } from '../../lib/api';
import { authorNames, counts, listFromText, normalizeIsbn, shelfOf } from '../../lib/util';
import { Alert, BookCover, Empty, Field, Icon, Modal, Pager, Spinner, useUi } from '../../components/ui';
import { BookDetail } from '../catalog/Catalog';
import SlipDialog from '../../components/SlipDialog';
import { PageHead } from './AdminApp';

export default function Books({ user, settings, route, go }) {
  const [q, setQ] = useState('');
  const [filter, setFilter] = useState('all');
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [editing, setEditing] = useState(route?.[1] === 'new' ? {} : null);
  const [openId, setOpenId] = useState(null);
  const [issuing, setIssuing] = useState(null);
  const { toast, confirm } = useUi();
  const reqId = useRef(0);

  function load(page = 1) {
    const id = ++reqId.current;
    setError('');
    booksApi.list({ q: q.trim(), available: filter === 'available' ? 1 : '', page, per_page: 20, sort: filter === 'recent' ? 'created_at' : 'title', dir: filter === 'recent' ? 'desc' : 'asc' })
      .then((r) => id === reqId.current && setData(r))
      .catch((e) => id === reqId.current && setError(e.message));
  }

  useEffect(() => {
    const t = setTimeout(() => load(1), q ? 260 : 0);
    return () => clearTimeout(t);
  }, [q, filter]);

  function patch(next) {
    if (!next) return;
    setData((d) => d && { ...d, data: d.data.map((b) => (b.book_id === next.book_id ? { ...b, ...next } : b)) });
  }

  async function remove(book) {
    const ok = await confirm({ title: 'Delete this book?', message: `“${book.title}” and its ${counts(book).total} copies will be removed from the catalog. Slips already printed for it are removed too.`, confirmLabel: 'Delete book', danger: true });
    if (!ok) return;
    try {
      await booksApi.delete(book.book_id);
      toast('Book deleted.');
      load(data?.current_page || 1);
    } catch (e) { toast(e.message, 'error'); }
  }

  async function returnOne(book, setBook) {
    try {
      const next = await booksApi.returnCopy(book.book_id);
      patch(next); setBook?.(next);
      toast('One copy is back on the shelf.');
    } catch (e) { toast(e.message, 'error'); }
  }

  async function markOut(book, setBook) {
    try {
      const next = await booksApi.markOut(book.book_id);
      patch(next); setBook?.(next);
      toast('One copy marked as out (no slip).');
    } catch (e) { toast(e.message, 'error'); }
  }

  return (
    <>
      <PageHead title="Books & copies" sub="Everything in the catalog, how many copies exist and how many are on the shelf.">
        <button className="btn btn-primary" onClick={() => setEditing({})}><Icon name="plus" />Add a book</button>
      </PageHead>
      <div className="main-body">
        <div className="toolbar">
          <div className="input-icon"><Icon name="search" /><input className="input" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Title, author, ISBN, call number, shelf…" aria-label="Search books" /></div>
          <div className="row-wrap">
            {[['all', 'All'], ['available', 'On the shelf'], ['recent', 'Newly added']].map(([k, l]) => (
              <button key={k} className={`chip ${filter === k ? 'on' : ''}`} onClick={() => setFilter(k)}>{l}</button>
            ))}
          </div>
        </div>

        <div className="card">
          {error && <Empty icon="alert" title="Could not load books">{error}</Empty>}
          {!data && !error && <Spinner />}
          {data && data.data.length === 0 && (
            <Empty icon="library" title={q ? 'No books match that search' : 'The catalog is empty'}>
              {!q && <button className="btn btn-primary" style={{ marginTop: 8 }} onClick={() => setEditing({})}><Icon name="plus" />Add the first book</button>}
            </Empty>
          )}
          {data && data.data.length > 0 && (
            <div className="table-wrap">
              <table className="table">
                <thead><tr><th>Book</th><th>Call no. / Shelf</th><th>Copies</th><th style={{ textAlign: 'right' }}>Actions</th></tr></thead>
                <tbody>
                  {data.data.map((b) => {
                    const c = counts(b);
                    return (
                      <tr key={b.book_id} style={{ cursor: 'pointer' }} onClick={() => setOpenId(b.book_id)}>
                        <td style={{ maxWidth: 420 }}>
                          <div className="book-row">
                            <BookCover book={b} />
                            <div style={{ minWidth: 0 }}>
                              <div className="t-title ellipsis">{b.title}</div>
                              <div className="t-sub ellipsis">{authorNames(b) || 'Unknown author'}{b.publication_year ? ` · ${b.publication_year}` : ''}</div>
                            </div>
                          </div>
                        </td>
                        <td style={{ maxWidth: 200 }}>
                          <div className="mono ellipsis" style={{ fontSize: 12.5 }}>{b.call_number || <span className="muted">—</span>}</div>
                          <div className="t-sub ellipsis">{shelfOf(b) || 'No shelf set'}</div>
                        </td>
                        <td>
                          <div className="inv">
                            <span className={`badge ${c.available ? 'badge-green' : c.total ? 'badge-red' : ''}`}>{c.available}/{c.total} in</span>
                            {c.out > 0 && <span className="badge badge-amber">{c.out} out</span>}
                          </div>
                        </td>
                        <td onClick={(e) => e.stopPropagation()}>
                          <div className="actions">
                            <button className="btn btn-sm btn-gold" disabled={!c.available} onClick={() => setIssuing(b)} title="Print a slip for a walk-in"><Icon name="printer" />Slip</button>
                            <button className="btn btn-sm" disabled={!c.out} onClick={() => returnOne(b)} title="A copy came back"><Icon name="undo" />Return</button>
                            <button className="icon-btn" onClick={() => setEditing(b)} title="Edit" aria-label={`Edit ${b.title}`}><Icon name="edit" /></button>
                            <button className="icon-btn" onClick={() => remove(b)} title="Delete" aria-label={`Delete ${b.title}`}><Icon name="trash" /></button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
          <Pager meta={data} onPage={load} />
        </div>
      </div>

      {openId && (
        <BookDetail
          id={openId}
          user={user}
          settings={settings}
          deskMode
          onClose={() => setOpenId(null)}
          onChanged={patch}
          extraActions={(book, setBook) => (
            <>
              <button className="btn" onClick={() => { setOpenId(null); setEditing(book); }}><Icon name="edit" />Edit</button>
              <button className="btn" disabled={!counts(book).out} onClick={() => returnOne(book, setBook)}><Icon name="undo" />Return a copy</button>
              <button className="btn btn-ghost" disabled={!counts(book).available} onClick={() => markOut(book, setBook)} title="Mark one copy out without printing a slip">Mark one out</button>
            </>
          )}
        />
      )}
      {issuing && (
        <SlipDialog book={issuing} user={user} mode="desk" settings={settings} onClose={() => setIssuing(null)} onDone={patch} />
      )}
      {editing && (
        <BookForm
          book={editing.book_id ? editing : null}
          onClose={() => { setEditing(null); if (route?.[1] === 'new') go('books'); }}
          onSaved={(saved, isNew) => {
            setEditing(null);
            toast(isNew ? `Added “${saved.title}”.` : 'Changes saved.');
            if (isNew) { setQ(''); setFilter('recent'); load(1); } else patch(saved);
            if (route?.[1] === 'new') go('books');
          }}
        />
      )}
    </>
  );
}

const BLANK = {
  isbn: '', call_number: '', title: '', subtitle: '', publisher_name: '', publication_year: '', published_date: '',
  edition: '', language: '', format: 'Print', shelf_location: '', copy_count: 1, description: '', cover_image_url: '',
  author_ids: [], author_names_text: '', author_details: [], subject_names_text: '',
};

function fromBook(b) {
  return {
    ...BLANK,
    isbn: b.isbn || '', call_number: b.call_number || '', title: b.title || '', subtitle: b.subtitle || '',
    publisher_name: b.publisher?.name || '', publication_year: b.publication_year || '',
    published_date: b.published_date ? String(b.published_date).slice(0, 10) : '',
    edition: b.edition || '', language: b.language || '', format: b.format || 'Print',
    shelf_location: shelfOf(b), copy_count: counts(b).total, description: b.description || '',
    cover_image_url: b.cover_image_url || '', author_ids: (b.authors || []).map((a) => a.author_id),
    subject_names_text: (b.subjects || []).map((s) => s.subject_name).join(', '),
  };
}

function BookForm({ book, onClose, onSaved }) {
  const [f, setF] = useState(book ? fromBook(book) : BLANK);
  const [authors, setAuthors] = useState([]);
  const [authorQ, setAuthorQ] = useState('');
  const [subjects, setSubjects] = useState([]);
  const [busy, setBusy] = useState(false);
  const [fetching, setFetching] = useState(false);
  const [error, setError] = useState('');
  const [note, setNote] = useState('');
  const [dupe, setDupe] = useState(null);
  const minCopies = book ? counts(book).out : 0;

  useEffect(() => {
    authorsApi.list({ per_page: 500 }).then((r) => setAuthors(r.data)).catch(() => {});
    subjectsApi.list().then(setSubjects).catch(() => {});
  }, []);

  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const shownAuthors = useMemo(() => {
    const needle = authorQ.trim().toLowerCase();
    return authors.filter((a) => f.author_ids.includes(a.author_id) || !needle || a.name.toLowerCase().includes(needle)).slice(0, 80);
  }, [authors, authorQ, f.author_ids]);

  async function fetchIsbn() {
    const isbn = normalizeIsbn(f.isbn);
    if (isbn.length !== 10 && isbn.length !== 13) { setError('An ISBN has 10 or 13 digits.'); return; }
    setFetching(true); setError(''); setNote(''); setDupe(null);
    try {
      const r = await isbnApi.lookup(isbn);
      if (r.duplicate && r.existing_book?.book_id !== book?.book_id) {
        setDupe(r.existing_book);
        setError(`This ISBN is already in the catalog as “${r.existing_book.title}”. Add copies to that book instead.`);
        return;
      }
      const b = r.book || {};
      setF((p) => ({
        ...p, isbn,
        title: b.title || p.title, subtitle: b.subtitle || p.subtitle,
        publisher_name: b.publisher_name || p.publisher_name,
        publication_year: b.publication_year || p.publication_year, published_date: b.published_date || p.published_date,
        description: b.description || p.description, cover_image_url: b.cover_image_url || p.cover_image_url,
        language: b.language || p.language,
        author_names_text: (b.author_names || []).join(', ') || p.author_names_text,
        author_details: b.author_details || [],
        subject_names_text: (b.subject_names || []).join(', ') || p.subject_names_text,
      }));
      setNote('Details filled in from the ISBN. Check them, add the call number and shelf, then save.');
    } catch (e) {
      setError(e.status === 404 ? 'No online record for this ISBN. Type the details in by hand.' : e.message);
    } finally {
      setFetching(false);
    }
  }

  async function save(e) {
    e.preventDefault();
    setError('');
    if (!f.title.trim()) return setError('The title is required.');
    if (dupe) return setError('Use a different ISBN before saving.');
    const wanted = listFromText(f.author_names_text).map((n) => n.toLowerCase());
    const payload = {
      title: f.title.trim(), subtitle: f.subtitle.trim() || null,
      isbn: normalizeIsbn(f.isbn) || null, call_number: f.call_number.trim() || null,
      publisher_name: f.publisher_name.trim() || null,
      publication_year: f.publication_year ? Number(f.publication_year) : null,
      published_date: f.published_date || null, edition: f.edition.trim() || null, language: f.language.trim() || null,
      format: f.format, shelf_location: f.shelf_location.trim() || null,
      copy_count: Math.max(minCopies, Number(f.copy_count) || 0),
      description: f.description.trim() || null, cover_image_url: f.cover_image_url.trim() || null,
      author_ids: f.author_ids,
      author_names: listFromText(f.author_names_text),
      author_details: (f.author_details || []).filter((d) => d?.name && wanted.includes(d.name.toLowerCase())),
      subject_names: listFromText(f.subject_names_text),
    };
    setBusy(true);
    try {
      const saved = book ? await booksApi.update(book.book_id, payload) : await booksApi.create(payload);
      onSaved(saved, !book);
    } catch (e2) {
      setError(e2.message);
    } finally {
      setBusy(false);
    }
  }

  const preview = { ...f, authors: [...authors.filter((a) => f.author_ids.includes(a.author_id)), ...listFromText(f.author_names_text).map((name) => ({ name }))] };

  return (
    <Modal
      wide
      title={book ? 'Edit book' : 'Add a book'}
      subtitle={book ? book.title : 'Start with the ISBN to fill most of this in automatically.'}
      onClose={onClose}
      footer={<>
        <button className="btn" type="button" onClick={onClose}>Cancel</button>
        <button className="btn btn-primary" form="book-form" disabled={busy || fetching}><Icon name="check" />{busy ? 'Saving…' : book ? 'Save changes' : 'Add to catalog'}</button>
      </>}
    >
      <form id="book-form" onSubmit={save} className="stack">
        <Alert>{error}</Alert>
        <Alert kind="ok">{note}</Alert>
        <div style={{ display: 'grid', gridTemplateColumns: '140px minmax(0,1fr)', gap: 20, alignItems: 'start' }}>
          <div className="stack" style={{ gap: 8, position: 'sticky', top: 0 }}>
            <BookCover book={preview} />
            <div className="hint" style={{ fontSize: 12, color: 'var(--ink-3)', textAlign: 'center' }}>Cover preview</div>
          </div>
          <div className="form-grid">
            <div className="section-title">Identify</div>
            <Field label="ISBN" hint="Scan the barcode or type it, then press Fetch.">
              <div className="lookup-row">
                <input className="input mono" value={f.isbn} onChange={(e) => { set('isbn')(e); setDupe(null); }} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); fetchIsbn(); } }} placeholder="978…" autoFocus={!book} />
                <button type="button" className="btn" onClick={fetchIsbn} disabled={fetching}><Icon name="scan" />{fetching ? 'Fetching…' : 'Fetch'}</button>
              </div>
            </Field>
            <Field label="Call number" hint="Printed on the slip so staff can find it fast.">
              <input className="input mono" value={f.call_number} onChange={set('call_number')} placeholder="QA76.73 .J38 2020" />
            </Field>

            <div className="section-title">Book</div>
            <Field label="Title *" className="span-2"><input className="input" value={f.title} onChange={set('title')} required /></Field>
            <Field label="Subtitle" className="span-2"><input className="input" value={f.subtitle} onChange={set('subtitle')} /></Field>
            <Field label="Authors already in the catalog">
              <input className="input" style={{ height: 34, marginBottom: 6 }} value={authorQ} onChange={(e) => setAuthorQ(e.target.value)} placeholder="Filter authors…" />
              <div className="author-pick">
                {shownAuthors.map((a) => (
                  <label key={a.author_id} className="check">
                    <input type="checkbox" checked={f.author_ids.includes(a.author_id)} onChange={(e) => setF({ ...f, author_ids: e.target.checked ? [...f.author_ids, a.author_id] : f.author_ids.filter((x) => x !== a.author_id) })} />
                    {a.name}
                  </label>
                ))}
                {shownAuthors.length === 0 && <span className="muted">No authors found.</span>}
              </div>
            </Field>
            <div className="stack" style={{ gap: 14 }}>
              <Field label="New authors" hint="Separate names with commas."><input className="input" value={f.author_names_text} onChange={set('author_names_text')} placeholder="Jose Rizal, …" /></Field>
              <Field label="Subjects" hint={subjects.length ? `In use: ${subjects.slice(0, 6).map((s) => s.subject_name).join(', ')}${subjects.length > 6 ? '…' : ''}` : 'Separate with commas.'}>
                <input className="input" value={f.subject_names_text} onChange={set('subject_names_text')} placeholder="Computer Science, Programming" />
              </Field>
            </div>

            <div className="section-title">Shelf & copies</div>
            <Field label="Shelf location" hint="Shown to students and printed on the slip."><input className="input" value={f.shelf_location} onChange={set('shelf_location')} placeholder="Filipiniana, Shelf B-3" /></Field>
            <Field label="Number of copies" hint={minCopies ? `At least ${minCopies}: that many are out on slips.` : 'Physical copies the library owns.'}>
              <div className="qty">
                <button type="button" className="btn" onClick={() => setF({ ...f, copy_count: Math.max(minCopies, (Number(f.copy_count) || 0) - 1) })} aria-label="One less copy">−</button>
                <input className="input" type="number" min={minCopies} max={10000} value={f.copy_count} onChange={set('copy_count')} />
                <button type="button" className="btn" onClick={() => setF({ ...f, copy_count: (Number(f.copy_count) || 0) + 1 })} aria-label="One more copy">+</button>
              </div>
            </Field>

            <div className="section-title">Publication</div>
            <Field label="Publisher"><input className="input" value={f.publisher_name} onChange={set('publisher_name')} /></Field>
            <Field label="Year"><input className="input" type="number" min="1000" max="9999" value={f.publication_year} onChange={set('publication_year')} /></Field>
            <Field label="Edition"><input className="input" value={f.edition} onChange={set('edition')} placeholder="2nd" /></Field>
            <Field label="Language"><input className="input" value={f.language} onChange={set('language')} placeholder="English" /></Field>
            <Field label="Format">
              <select className="input" value={f.format} onChange={set('format')}><option>Print</option><option>Ebook</option><option>Audio</option></select>
            </Field>
            <Field label="Published date"><input className="input" type="date" value={f.published_date} onChange={set('published_date')} /></Field>
            <Field label="Cover image link" className="span-2" hint="Leave empty to use the ISBN cover, or a made-up cover if there is none."><input className="input" value={f.cover_image_url} onChange={set('cover_image_url')} placeholder="https://…" /></Field>
            <Field label="Description" className="span-2"><textarea className="input" rows={4} value={f.description} onChange={set('description')} /></Field>
          </div>
        </div>
      </form>
    </Modal>
  );
}
