import React, { useEffect, useRef, useState } from 'react';
import { usersApi } from '../../lib/api';
import { courseList, initials } from '../../lib/util';
import { Alert, Empty, Field, Icon, Modal, Pager, Spinner, useUi } from '../../components/ui';
import { PageHead } from './AdminApp';

export default function People({ user, settings }) {
  const [q, setQ] = useState('');
  const [role, setRole] = useState('');
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [editing, setEditing] = useState(null);
  const { toast, confirm } = useUi();
  const reqId = useRef(0);

  function load(page = 1) {
    const id = ++reqId.current;
    usersApi.list({ q: q.trim(), role, page, per_page: 25 })
      .then((r) => id === reqId.current && setData(r))
      .catch((e) => id === reqId.current && setError(e.message));
  }
  useEffect(() => { const t = setTimeout(() => load(1), q ? 260 : 0); return () => clearTimeout(t); }, [q, role]);

  async function remove(p) {
    const ok = await confirm({ title: `Delete ${p.name}?`, message: 'Their account is removed. Slips they printed stay in the history.', confirmLabel: 'Delete account', danger: true });
    if (!ok) return;
    try { await usersApi.delete(p.id); toast('Account deleted.'); load(data?.current_page || 1); } catch (e) { toast(e.message, 'error'); }
  }

  return (
    <>
      <PageHead title="Students & staff" sub="Accounts that can sign in. Reset a forgotten password from here.">
        <button className="btn btn-primary" onClick={() => setEditing({ role: 'student' })}><Icon name="plus" />Add account</button>
      </PageHead>
      <div className="main-body">
        <div className="toolbar">
          <div className="input-icon"><Icon name="search" /><input className="input" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Name, email, student ID, course…" aria-label="Search people" /></div>
          <div className="row-wrap">
            {[['', 'Everyone'], ['student', 'Students'], ['admin', 'Librarians']].map(([k, l]) => (
              <button key={k} className={`chip ${role === k ? 'on' : ''}`} onClick={() => setRole(k)}>{l}</button>
            ))}
          </div>
        </div>
        <div className="card">
          {error && <Empty icon="alert" title="Could not load accounts">{error}</Empty>}
          {!data && !error && <Spinner />}
          {data && data.data.length === 0 && <Empty icon="users" title="No accounts found" />}
          {data && data.data.length > 0 && (
            <div className="table-wrap">
              <table className="table">
                <thead><tr><th>Name</th><th>Student ID</th><th>Course</th><th>Role</th><th>Slips</th><th /></tr></thead>
                <tbody>
                  {data.data.map((p) => (
                    <tr key={p.id}>
                      <td style={{ maxWidth: 340 }}>
                        <div className="row">
                          <span className="avatar" style={p.role === 'admin' ? {} : { background: '#E6E5F4', color: 'var(--navy-2)' }}>{initials(p.name)}</span>
                          <div style={{ minWidth: 0 }}>
                            <div className="t-title ellipsis">{p.name}{p.id === user.id && <span className="muted"> (you)</span>}</div>
                            <div className="t-sub ellipsis">{p.email}</div>
                          </div>
                        </div>
                      </td>
                      <td className="mono" style={{ fontSize: 12.5 }}>{p.student_id || <span className="muted">—</span>}</td>
                      <td>{[p.course, p.year].filter(Boolean).join(' · ') || <span className="muted">—</span>}</td>
                      <td>{p.role === 'admin' ? <span className="badge badge-gold">Librarian</span> : <span className="badge badge-navy">Student</span>}</td>
                      <td><b>{p.print_transactions_count}</b></td>
                      <td>
                        <div className="actions">
                          <button className="icon-btn" onClick={() => setEditing(p)} title="Edit" aria-label={`Edit ${p.name}`}><Icon name="edit" /></button>
                          <button className="icon-btn" onClick={() => remove(p)} disabled={p.id === user.id} title="Delete" aria-label={`Delete ${p.name}`}><Icon name="trash" /></button>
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
      {editing && (
        <PersonForm person={editing} settings={settings} onClose={() => setEditing(null)}
          onSaved={() => { setEditing(null); toast('Account saved.'); load(data?.current_page || 1); }} />
      )}
    </>
  );
}

function PersonForm({ person, settings, onClose, onSaved }) {
  const isNew = !person.id;
  const [f, setF] = useState({ name: person.name || '', email: person.email || '', student_id: person.student_id || '', course: person.course || '', year: person.year || '', role: person.role || 'student', password: '' });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const courses = courseList(settings);

  async function save(e) {
    e.preventDefault();
    setBusy(true); setError('');
    const payload = { ...f, student_id: f.student_id || null, course: f.course || null, year: f.year || null };
    if (!isNew && !payload.password) delete payload.password;
    try {
      if (isNew) await usersApi.create(payload); else await usersApi.update(person.id, payload);
      onSaved();
    } catch (e2) { setError(e2.message); } finally { setBusy(false); }
  }

  return (
    <Modal title={isNew ? 'Add account' : `Edit ${person.name}`} onClose={onClose}
      footer={<><button className="btn" onClick={onClose}>Cancel</button><button className="btn btn-primary" form="person-form" disabled={busy}>{busy ? 'Saving…' : 'Save'}</button></>}>
      <form id="person-form" className="stack" onSubmit={save}>
        <Alert>{error}</Alert>
        <div className="form-grid">
          <Field label="Full name *" className="span-2"><input className="input" value={f.name} onChange={set('name')} required autoFocus /></Field>
          <Field label="Email *" className="span-2"><input className="input" type="email" value={f.email} onChange={set('email')} required /></Field>
          <Field label="Student ID"><input className="input" value={f.student_id} onChange={set('student_id')} /></Field>
          <Field label="Role">
            <select className="input" value={f.role} onChange={set('role')}><option value="student">Student</option><option value="admin">Librarian</option></select>
          </Field>
          <Field label="College / Course">
            <select className="input" value={f.course} onChange={set('course')}>
              <option value="">—</option>
              {[...new Set([...courses, f.course].filter(Boolean))].map((c) => <option key={c}>{c}</option>)}
            </select>
          </Field>
          <Field label="Year level"><input className="input" value={f.year} onChange={set('year')} placeholder="3rd Year" /></Field>
          <Field label={isNew ? 'Password *' : 'New password'} className="span-2" hint={isNew ? 'At least 6 characters. Give it to the student; they can change it under Profile.' : 'Leave empty to keep the current password. Type one to reset it.'}>
            <input className="input" type="text" value={f.password} onChange={set('password')} required={isNew} minLength={6} autoComplete="new-password" />
          </Field>
        </div>
      </form>
    </Modal>
  );
}
