import React, { useEffect, useMemo, useRef, useState } from 'react';
import { authorsApi, booksApi, isbnApi, subjectsApi } from '../../lib/api';
import { counts, isValidIsbn, listFromText, nameKey, normalizeIsbn, shelfOf } from '../../lib/util';
import { Alert, BookCover, Field, Icon, Modal, useUi } from '../../components/ui';

const BLANK = {
  isbn: '', call_number: '', title: '', subtitle: '', publisher_name: '', publication_year: '', published_date: '',
  edition: '', language: '', format: 'Print', shelf_location: '', copy_count: 1, description: '', cover_image_url: '',
  subject_names_text: '',
};

function fromBook(b) {
  return {
    ...BLANK,
    isbn: b.isbn || '', call_number: b.call_number || '', title: b.title || '', subtitle: b.subtitle || '',
    publisher_name: b.publisher?.name || '', publication_year: b.publication_year || '',
    published_date: b.published_date ? String(b.published_date).slice(0, 10) : '',
    edition: b.edition || '', language: b.language || '', format: b.format || 'Print',
    shelf_location: shelfOf(b), copy_count: counts(b).total, description: b.description || '',
    cover_image_url: b.cover_image_url || '',
    subject_names_text: (b.subjects || []).map((s) => s.subject_name).join(', '),
  };
}

// add / edit a book. scan or type the isbn and most of it fills in by itself.
export default function BookForm({ book, onClose, onSaved, onOpenBook }) {
  const [f, setF] = useState(book ? fromBook(book) : BLANK);
  const [chips, setChips] = useState(() => (book?.authors || []).map((a) => ({ name: a.name, author_id: a.author_id })));
  const [authorInput, setAuthorInput] = useState('');
  const [catalogAuthors, setCatalogAuthors] = useState([]);
  const [subjects, setSubjects] = useState([]);
  const [busy, setBusy] = useState(false);
  const [lookup, setLookup] = useState({ state: 'idle' }); // idle | loading | done | failed
  const [dupe, setDupe] = useState(null);
  const [error, setError] = useState('');
  const lastIsbn = useRef(normalizeIsbn(book?.isbn));
  const lastFill = useRef({});
  const isbnRef = useRef(null);
  const { toast } = useUi();
  const minCopies = book ? counts(book).out : 0;

  useEffect(() => {
    authorsApi.list({ per_page: 1000 }).then((r) => setCatalogAuthors(r.data)).catch(() => {});
    subjectsApi.list().then(setSubjects).catch(() => {});
  }, []);

  const byKey = useMemo(() => Object.fromEntries(catalogAuthors.map((a) => [nameKey(a.name), a])), [catalogAuthors]);

  // once the author list loads, link chips to authors already in the catalog
  useEffect(() => {
    setChips((list) => list.map((c) => (c.author_id || !byKey[nameKey(c.name)] ? c : { ...c, author_id: byKey[nameKey(c.name)].author_id })));
  }, [byKey]);

  const set = (k) => (e) => setF((p) => ({ ...p, [k]: e.target.value }));

  // a barcode scanner types the digits fast: look up as soon as the isbn is complete and valid
  useEffect(() => {
    const isbn = normalizeIsbn(f.isbn);
    if (!isValidIsbn(isbn) || isbn === lastIsbn.current) return undefined;
    const t = setTimeout(() => runLookup(false), 350);
    return () => clearTimeout(t);
  }, [f.isbn]);

  async function runLookup(fresh) {
    const isbn = normalizeIsbn(f.isbn);
    if (!isbn) { setError('Type or scan the ISBN first.'); return; }
    if (!isValidIsbn(isbn)) { setError('This ISBN looks mistyped: its last digit does not match. Check the number on the barcode.'); return; }
    lastIsbn.current = isbn;
    setError(''); setDupe(null);
    setLookup({ state: 'loading' });
    try {
      const r = await isbnApi.lookup(isbn, fresh);
      if (lastIsbn.current !== isbn) return; // a newer scan replaced this one
      if (r.duplicate && r.existing_book?.book_id !== book?.book_id) setDupe(r.existing_book);
      apply(r.book || {}, r.isbn13 || isbn);
      setLookup({ state: 'done', sources: r.sources || [], callFrom: r.book?.call_number_from, cached: r.cached });
    } catch (e) {
      if (lastIsbn.current !== isbn) return;
      // the duplicate check works even when the internet does not
      if (e.data?.duplicate && e.data.existing_book?.book_id !== book?.book_id) setDupe(e.data.existing_book);
      setLookup({ state: 'failed', message: e.message, offline: e.status === 503 });
    }
  }

  // fill empty fields, or fields still holding the last lookup's value; never what the librarian typed
  function apply(b, isbn) {
    const values = {
      isbn, title: b.title, subtitle: b.subtitle, publisher_name: b.publisher_name,
      publication_year: b.publication_year ? String(b.publication_year) : '', published_date: b.published_date || '',
      description: b.description, cover_image_url: b.cover_image_url, language: b.language,
      call_number: b.call_number, subject_names_text: (b.subject_names || []).join(', '),
    };
    setF((prev) => {
      const next = { ...prev };
      for (const [k, v] of Object.entries(values)) {
        if (v && (!prev[k] || String(prev[k]) === String(lastFill.current[k] ?? '') || k === 'isbn')) next[k] = v;
      }
      lastFill.current = values;
      return next;
    });
    const details = Object.fromEntries((b.author_details || []).map((d) => [nameKey(d.name), d]));
    const found = (b.author_names || []).map((name) => {
      const existing = byKey[nameKey(name)];
      return existing ? { name: existing.name, author_id: existing.author_id } : { name, details: details[nameKey(name)] || null, fromLookup: true };
    });
    if (found.length) {
      // keep authors the librarian added by hand, replace ones from an earlier lookup
      setChips((list) => mergeChips(list.filter((c) => !c.fromLookup), found));
    }
  }

  function addAuthor(raw) {
    const names = listFromText(raw);
    if (!names.length) return;
    setChips((list) => mergeChips(list, names.map((name) => {
      const existing = byKey[nameKey(name)];
      return existing ? { name: existing.name, author_id: existing.author_id } : { name };
    })));
    setAuthorInput('');
  }

  async function addCopyToExisting() {
    try {
      const current = await booksApi.get(dupe.book_id);
      const updated = await booksApi.update(dupe.book_id, { copy_count: counts(current).total + 1 });
      toast(`Added a copy. “${updated.title}” now has ${counts(updated).total} copies.`);
      onSaved(updated, false, true);
      reset();
    } catch (e) { setError(e.message); }
  }

  function reset() {
    setF(BLANK); setChips([]); setDupe(null); setLookup({ state: 'idle' }); setError('');
    lastIsbn.current = ''; lastFill.current = {};
    setTimeout(() => isbnRef.current?.focus(), 50);
  }

  async function save(addNext) {
    setError('');
    if (!f.title.trim()) return setError('The title is required.');
    if (dupe) return setError(`This ISBN is already in the catalog as “${dupe.title}”. Use “Add 1 copy” instead, or change the ISBN.`);
    const pending = listFromText(authorInput);
    const allChips = pending.length ? mergeChips(chips, pending.map((name) => ({ name }))) : chips;
    const payload = {
      title: f.title.trim(), subtitle: f.subtitle.trim() || null,
      isbn: normalizeIsbn(f.isbn) || null, call_number: f.call_number.trim() || null,
      publisher_name: f.publisher_name.trim() || null,
      publication_year: f.publication_year ? Number(f.publication_year) : null,
      published_date: f.published_date || null, edition: f.edition.trim() || null, language: f.language.trim() || null,
      format: f.format, shelf_location: f.shelf_location.trim() || null,
      copy_count: Math.max(minCopies, Number(f.copy_count) || 0),
      description: f.description.trim() || null, cover_image_url: f.cover_image_url.trim() || null,
      author_ids: allChips.filter((c) => c.author_id).map((c) => c.author_id),
      author_names: allChips.filter((c) => !c.author_id).map((c) => c.name),
      author_details: allChips.filter((c) => !c.author_id && c.details).map((c) => ({
        name: c.name, birth_date: c.details.birth_date || null, death_date: c.details.death_date || null, bio: c.details.bio || null,
      })),
      subject_names: listFromText(f.subject_names_text),
    };
    setBusy(true);
    try {
      const saved = book ? await booksApi.update(book.book_id, payload) : await booksApi.create(payload);
      if (addNext && !book) {
        toast(`Added “${saved.title}”. Scan the next book.`);
        onSaved(saved, true, true);
        reset();
        // remember new authors for the next book
        authorsApi.list({ per_page: 1000 }).then((r) => setCatalogAuthors(r.data)).catch(() => {});
      } else {
        onSaved(saved, !book, false);
      }
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  const preview = { ...f, authors: chips };
  const suggestions = catalogAuthors.filter((a) => !chips.some((c) => nameKey(c.name) === nameKey(a.name)));

  return (
    <Modal
      wide
      title={book ? 'Edit book' : 'Add a book'}
      subtitle={book ? book.title : 'Scan the barcode (or type the ISBN). Most details fill in by themselves.'}
      onClose={onClose}
      footer={<>
        <button className="btn" type="button" onClick={onClose}>Cancel</button>
        {!book && <button className="btn" type="button" onClick={() => save(true)} disabled={busy}><Icon name="plus" />Save &amp; add next</button>}
        <button className="btn btn-primary" type="button" onClick={() => save(false)} disabled={busy}><Icon name="check" />{busy ? 'Saving…' : book ? 'Save changes' : 'Add to catalog'}</button>
      </>}
    >
      <form className="stack" onSubmit={(e) => { e.preventDefault(); save(false); }}>
        <Alert>{error}</Alert>
        {dupe && (
          <div className="alert alert-warn">
            <Icon name="info" />
            <div className="grow">
              <b>Already in the catalog:</b> “{dupe.title}” with {dupe.copies} {dupe.copies === 1 ? 'copy' : 'copies'}.
              <div className="row-wrap" style={{ marginTop: 8 }}>
                <button type="button" className="btn btn-sm btn-primary" onClick={addCopyToExisting}><Icon name="plus" />Add 1 copy to it</button>
                {onOpenBook && <button type="button" className="btn btn-sm" onClick={() => onOpenBook(dupe.book_id)}>Edit that book</button>}
              </div>
            </div>
          </div>
        )}
        <div style={{ display: 'grid', gridTemplateColumns: '140px minmax(0,1fr)', gap: 20, alignItems: 'start' }}>
          <div className="stack" style={{ gap: 8, position: 'sticky', top: 0 }}>
            <BookCover book={preview} />
            <div className="hint" style={{ fontSize: 12, color: 'var(--ink-3)', textAlign: 'center' }}>Cover preview</div>
          </div>
          <div className="form-grid">
            <div className="section-title">Identify</div>
            <Field label="ISBN" className="span-2">
              <div className="lookup-row">
                <div className="input-icon grow">
                  <Icon name="scan" />
                  <input
                    ref={isbnRef} className="input mono" value={f.isbn} autoFocus={!book}
                    onChange={(e) => { set('isbn')(e); setDupe(null); if (lookup.state !== 'loading') setLookup({ state: 'idle' }); }}
                    onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); runLookup(false); } }}
                    placeholder="Scan the barcode or type 978…"
                  />
                </div>
                <button type="button" className="btn" onClick={() => runLookup(lookup.state === 'done')} disabled={lookup.state === 'loading'}>
                  <Icon name={lookup.state === 'done' ? 'refresh' : 'search'} />{lookup.state === 'loading' ? 'Looking up…' : lookup.state === 'done' ? 'Fetch again' : 'Fetch details'}
                </button>
              </div>
              <LookupStatus lookup={lookup} isbn={f.isbn} />
            </Field>
            <Field label="Call number" hint={lookup.callFrom && f.call_number ? `Suggested from ${lookup.callFrom}. Make it match the label on the spine.` : 'Printed on the slip so staff can find the book fast.'}>
              <input className="input mono" value={f.call_number} onChange={set('call_number')} placeholder="QA76.73 .J38 2020" />
            </Field>
            <Field label="Format">
              <select className="input" value={f.format} onChange={set('format')}><option>Print</option><option>Ebook</option><option>Audio</option></select>
            </Field>

            <div className="section-title">Book</div>
            <Field label="Title *" className="span-2"><input className="input" value={f.title} onChange={set('title')} required /></Field>
            <Field label="Subtitle" className="span-2"><input className="input" value={f.subtitle} onChange={set('subtitle')} /></Field>
            <Field label="Authors" className="span-2" hint="Authors already in the catalog are linked; new names are added when you save.">
              <div className="chip-box">
                {chips.map((c, i) => (
                  <span key={`${c.name}-${i}`} className={`author-chip ${c.author_id ? 'known' : 'new'}`} title={c.author_id ? 'Already in the catalog' : 'New author, added on save'}>
                    {c.name}<small>{c.author_id ? 'in catalog' : 'new'}</small>
                    <button type="button" onClick={() => setChips(chips.filter((_, j) => j !== i))} aria-label={`Remove ${c.name}`}><Icon name="x" /></button>
                  </span>
                ))}
                <input
                  className="chip-input" list="author-suggestions" value={authorInput}
                  onChange={(e) => { if (e.target.value.endsWith(',')) addAuthor(e.target.value); else setAuthorInput(e.target.value); }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') { e.preventDefault(); addAuthor(authorInput); }
                    if (e.key === 'Backspace' && !authorInput && chips.length) setChips(chips.slice(0, -1));
                  }}
                  onBlur={() => addAuthor(authorInput)}
                  placeholder={chips.length ? 'Add another author…' : 'Type an author and press Enter'}
                />
                <datalist id="author-suggestions">{suggestions.slice(0, 200).map((a) => <option key={a.author_id} value={a.name} />)}</datalist>
              </div>
            </Field>
            <Field label="Subjects" className="span-2" hint={subjects.length ? `Separate with commas. In use: ${subjects.slice(0, 6).map((s) => s.subject_name).join(', ')}${subjects.length > 6 ? '…' : ''}` : 'Separate with commas.'}>
              <input className="input" value={f.subject_names_text} onChange={set('subject_names_text')} placeholder="Computer Science, Programming" />
            </Field>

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
            <Field label="Published date"><input className="input" type="date" value={f.published_date} onChange={set('published_date')} /></Field>
            <Field label="Cover image link" hint="Empty: uses the ISBN cover, or a made-up cover."><input className="input" value={f.cover_image_url} onChange={set('cover_image_url')} placeholder="https://…" /></Field>
            <Field label="Description" className="span-2"><textarea className="input" rows={4} value={f.description} onChange={set('description')} /></Field>
          </div>
        </div>
      </form>
    </Modal>
  );
}

function mergeChips(list, more) {
  const out = [...list];
  for (const c of more) {
    if (!out.some((x) => nameKey(x.name) === nameKey(c.name))) out.push(c);
  }
  return out;
}

function LookupStatus({ lookup, isbn }) {
  const clean = normalizeIsbn(isbn);
  if (lookup.state === 'loading') {
    return <div className="lookup-status"><div className="spinner" style={{ width: 14, height: 14, borderWidth: 2 }} />Looking up Google Books and Open Library… slow internet can take up to 30 seconds.</div>;
  }
  if (lookup.state === 'done') {
    return <div className="lookup-status ok"><Icon name="checkCircle" />Filled in from {lookup.sources.join(' and ') || 'the book databases'}{lookup.cached ? ' (saved earlier)' : ''}. Check the details, add the shelf, then save.</div>;
  }
  if (lookup.state === 'failed') {
    return <div className={`lookup-status ${lookup.offline ? 'warn' : 'bad'}`}><Icon name="alert" />{lookup.message}</div>;
  }
  if (clean.length >= 10 && !isValidIsbn(clean)) {
    return <div className="lookup-status bad"><Icon name="alert" />This ISBN looks mistyped: the last digit does not match.</div>;
  }
  return null;
}
