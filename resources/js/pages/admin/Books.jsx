import React, { useEffect, useRef, useState } from 'react';
import { booksApi } from '../../lib/api';
import { authorNames, counts, shelfOf } from '../../lib/util';
import { BookCover, Empty, Icon, Pager, RatingBadge, Spinner, useUi } from '../../components/ui';
import { BookDetail } from '../catalog/Catalog';
import SlipDialog from '../../components/SlipDialog';
import { PageHead } from './AdminApp';
import BookForm from './BookForm';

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

  // "add a book" links (#/admin/books/new) also work while this page is open
  useEffect(() => { if (route?.[1] === 'new') setEditing((e) => e || {}); }, [route?.[1]]);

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
                              <RatingBadge book={b} />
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
          key={editing.book_id || 'new'}
          book={editing.book_id ? editing : null}
          onClose={() => { setEditing(null); if (route?.[1] === 'new') go('books'); }}
          onOpenBook={(id) => booksApi.get(id).then(setEditing).catch((e) => toast(e.message, 'error'))}
          onSaved={(saved, isNew, keepOpen) => {
            // keepOpen: "save & add next" or a copy added to a book that was already there
            if (isNew) { setQ(''); setFilter('recent'); load(1); } else { patch(saved); if (keepOpen) load(data?.current_page || 1); }
            if (keepOpen) return;
            setEditing(null);
            toast(isNew ? `Added “${saved.title}”.` : 'Changes saved.');
            if (route?.[1] === 'new') go('books');
          }}
        />
      )}
    </>
  );
}

