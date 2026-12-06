import React, { useEffect, useRef, useState } from 'react';
import { authorsApi } from '../../lib/api';
import { initials } from '../../lib/util';
import { Alert, Empty, Field, Icon, Modal, Pager, Spinner, useUi } from '../../components/ui';
import { PageHead } from './AdminApp';

const BLANK = { name: '', author_type: 'Personal', birth_date: '', death_date: '', bio: '' };

export default function Authors() {
  const [q, setQ] = useState('');
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [editing, setEditing] = useState(null);
  const { toast, confirm } = useUi();
  const reqId = useRef(0);

  function load(page = 1) {
    const id = ++reqId.current;
    authorsApi.list({ q: q.trim(), page, per_page: 20 })
      .then((r) => id === reqId.current && setData(r))
      .catch((e) => id === reqId.current && setError(e.message));
  }
  useEffect(() => { const t = setTimeout(() => load(1), q ? 260 : 0); return () => clearTimeout(t); }, [q]);

  async function remove(a) {
    const ok = await confirm({
      title: `Delete ${a.name}?`,
      message: a.books_count ? `${a.name} is linked to ${a.books_count} book(s). The books stay, only the author link is removed.` : 'This author has no books.',
      confirmLabel: 'Delete author', danger: true,
    });
    if (!ok) return;
    try { await authorsApi.delete(a.author_id); toast('Author deleted.'); load(data?.current_page || 1); } catch (e) { toast(e.message, 'error'); }
  }

  return (
    <>
      <PageHead title="Authors" sub="People and organizations behind the books. Most are added automatically from ISBN lookups.">
        <button className="btn btn-primary" onClick={() => setEditing(BLANK)}><Icon name="plus" />Add author</button>
      </PageHead>
      <div className="main-body">
        <div className="toolbar">
          <div className="input-icon"><Icon name="search" /><input className="input" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search authors…" aria-label="Search authors" /></div>
        </div>
        <div className="card">
          {error && <Empty icon="alert" title="Could not load authors">{error}</Empty>}
          {!data && !error && <Spinner />}
          {data && data.data.length === 0 && <Empty icon="pen" title="No authors found" />}
          {data && data.data.length > 0 && (
            <div className="table-wrap">
              <table className="table">
                <thead><tr><th>Author</th><th>Type</th><th>Life</th><th>Books</th><th /></tr></thead>
                <tbody>
                  {data.data.map((a) => (
                    <tr key={a.author_id}>
                      <td style={{ maxWidth: 420 }}>
                        <div className="row">
                          <span className="avatar" style={{ background: '#E6E5F4', color: 'var(--navy-2)' }}>{initials(a.name)}</span>
                          <div style={{ minWidth: 0 }}>
                            <div className="t-title ellipsis">{a.name}</div>
                            {a.bio && <div className="t-sub ellipsis">{a.bio}</div>}
                          </div>
                        </div>
                      </td>
                      <td><span className="badge">{a.author_type}</span></td>
                      <td className="t-sub nowrap">{years(a)}</td>
                      <td><b>{a.books_count}</b></td>
                      <td>
                        <div className="actions">
                          <button className="icon-btn" onClick={() => setEditing(a)} title="Edit" aria-label={`Edit ${a.name}`}><Icon name="edit" /></button>
                          <button className="icon-btn" onClick={() => remove(a)} title="Delete" aria-label={`Delete ${a.name}`}><Icon name="trash" /></button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <Pager meta={data} onPage={load} />
        </div>
      </div>
      {editing && <AuthorForm author={editing} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); toast('Author saved.'); load(data?.current_page || 1); }} />}
    </>
  );
}

function years(a) {
  const b = a.birth_date ? String(a.birth_date).slice(0, 4) : '';
  const d = a.death_date ? String(a.death_date).slice(0, 4) : '';
  return b || d ? `${b || '?'} – ${d}` : '—';
}

function AuthorForm({ author, onClose, onSaved }) {
  const [f, setF] = useState({
    name: author.name || '', author_type: author.author_type || 'Personal',
    birth_date: author.birth_date ? String(author.birth_date).slice(0, 10) : '',
    death_date: author.death_date ? String(author.death_date).slice(0, 10) : '',
    bio: author.bio || '',
  });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });

  async function save(e) {
    e.preventDefault();
    setBusy(true); setError('');
    const payload = { ...f, name: f.name.trim(), birth_date: f.birth_date || null, death_date: f.death_date || null, bio: f.bio.trim() || null };
    try {
      if (author.author_id) await authorsApi.update(author.author_id, payload); else await authorsApi.create(payload);
      onSaved();
    } catch (e2) { setError(e2.message); } finally { setBusy(false); }
  }

  return (
    <Modal title={author.author_id ? 'Edit author' : 'Add author'} onClose={onClose}
      footer={<><button className="btn" onClick={onClose}>Cancel</button><button className="btn btn-primary" form="author-form" disabled={busy}>{busy ? 'Saving…' : 'Save'}</button></>}>
      <form id="author-form" className="stack" onSubmit={save}>
        <Alert>{error}</Alert>
        <div className="form-grid">
          <Field label="Name *" className="span-2"><input className="input" value={f.name} onChange={set('name')} required autoFocus /></Field>
          <Field label="Type"><select className="input" value={f.author_type} onChange={set('author_type')}><option>Personal</option><option>Corporate</option></select></Field>
          <div />
          <Field label="Born"><input className="input" type="date" value={f.birth_date} onChange={set('birth_date')} /></Field>
          <Field label="Died"><input className="input" type="date" value={f.death_date} onChange={set('death_date')} /></Field>
          <Field label="Short bio" className="span-2"><textarea className="input" rows={4} value={f.bio} onChange={set('bio')} maxLength={2000} /></Field>
        </div>
      </form>
    </Modal>
  );
}
