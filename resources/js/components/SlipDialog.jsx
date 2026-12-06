import React, { useState } from 'react';
import { slipsApi } from '../lib/api';
import { desktop, printSlip, viewSlip } from '../lib/desktop';
import { courseList, shelfOf } from '../lib/util';
import { Alert, Field, Icon, Modal } from './ui';

const TYPES = ['Book', 'Periodicals', 'Thesis/Dissertation', 'Others'];

// asks who is borrowing, makes the slip, then prints it on a7.
// mode: 'student' (signed in), 'guest' (kiosk) or 'desk' (librarian for a walk-in)
export default function SlipDialog({ book, user, mode, settings, onClose, onDone }) {
  const courses = courseList(settings);
  const [form, setForm] = useState({
    requester_name: '', student_id: '', course: '', year: '', material_type: book.format === 'Print' || !book.format ? 'Book' : 'Others',
  });
  const [otherCourse, setOtherCourse] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState(null);
  const [printing, setPrinting] = useState(false);
  const [printNote, setPrintNote] = useState('');

  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });
  const needsDetails = mode !== 'student';

  async function submit(e) {
    e.preventDefault();
    setError('');
    if (needsDetails && !form.requester_name.trim()) return setError('Please type the name of the person borrowing.');
    if (needsDetails && !form.course.trim()) return setError('Please choose a college, course or department.');
    setBusy(true);
    try {
      const payload = needsDetails ? form : { material_type: form.material_type, course: user?.course ? undefined : form.course };
      const result = await slipsApi.create(book.book_id, payload);
      setDone(result);
      onDone?.(result.book);
      // the desktop app can print straight away; a browser waits for a click
      if (desktop && desktop.autoPrint?.() !== false) await doPrint(result.print_url);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function doPrint(url = done?.print_url) {
    setPrinting(true);
    setPrintNote('');
    try {
      const res = await printSlip(url);
      if (res && res.ok === false) setPrintNote(res.message || 'The printer did not take the slip.');
      else if (desktop) setPrintNote(res?.message || 'Sent to the printer.');
    } catch (err) {
      setPrintNote(err.message);
    } finally {
      setPrinting(false);
    }
  }

  if (done) {
    const shelf = shelfOf(done.book) || shelfOf(book);
    return (
      <Modal
        title="Your slip is ready"
        subtitle={`Slip No. ${done.transaction?.slip_number}`}
        onClose={onClose}
        footer={<>
          <button className="btn" onClick={() => viewSlip(done.print_url)}><Icon name="eye" />Preview</button>
          <button className="btn btn-gold" onClick={() => doPrint()} disabled={printing}><Icon name="printer" />{printing ? 'Printing…' : desktop ? 'Print again' : 'Print slip'}</button>
          <button className="btn btn-primary" onClick={onClose}>Done</button>
        </>}
      >
        <div className="stack">
          <div className="row" style={{ alignItems: 'flex-start' }}>
            <span className="avatar" style={{ background: 'var(--green-soft)', color: 'var(--green)' }}><Icon name="check" width={18} height={18} /></span>
            <div>
              <b className="serif" style={{ fontSize: 17 }}>{book.title}</b>
              <div className="muted">Bring the printed A7 slip to the library staff in-charge.</div>
            </div>
          </div>
          {shelf && (
            <div className="shelf-callout"><Icon name="mapPin" /><div>Find it at<b>{shelf}</b></div></div>
          )}
          {printNote && <Alert kind={/sent|printed/i.test(printNote) ? 'ok' : 'warn'}>{printNote}</Alert>}
        </div>
      </Modal>
    );
  }

  return (
    <Modal
      title={mode === 'desk' ? 'Issue a reference slip' : 'Request this book'}
      subtitle={book.title}
      onClose={onClose}
      footer={<>
        <button className="btn" type="button" onClick={onClose}>Cancel</button>
        <button className="btn btn-gold" form="slip-form" type="submit" disabled={busy}><Icon name="printer" />{busy ? 'Preparing…' : 'Print A7 slip'}</button>
      </>}
    >
      <form id="slip-form" className="stack" onSubmit={submit}>
        <Alert>{error}</Alert>
        <Field label="What type of library material?">
          <div className="row-wrap">
            {TYPES.map((t) => (
              <button type="button" key={t} className={`chip ${form.material_type === t ? 'on' : ''}`} onClick={() => setForm({ ...form, material_type: t })}>
                {form.material_type === t && <Icon name="check" width={14} height={14} />}{t}
              </button>
            ))}
          </div>
        </Field>

        {needsDetails ? (
          <div className="form-grid">
            <Field label="Full name *" className="span-2">
              <input className="input" autoFocus value={form.requester_name} onChange={set('requester_name')} placeholder="Juan Dela Cruz" maxLength={255} />
            </Field>
            <Field label="Student / Employee ID">
              <input className="input" value={form.student_id} onChange={set('student_id')} placeholder="2023-00123" maxLength={100} />
            </Field>
            <Field label="Year level">
              <select className="input" value={form.year} onChange={set('year')}>
                <option value="">—</option>
                {['1st Year', '2nd Year', '3rd Year', '4th Year', '5th Year', 'Graduate'].map((y) => <option key={y}>{y}</option>)}
              </select>
            </Field>
            <Field label="College / Course / Department *" className="span-2">
              {otherCourse || courses.length === 0 ? (
                <input className="input" value={form.course} onChange={set('course')} placeholder="e.g. BSIT" maxLength={255} />
              ) : (
                <select className="input" value={form.course} onChange={(e) => {
                  if (e.target.value === '__other') { setOtherCourse(true); setForm({ ...form, course: '' }); } else set('course')(e);
                }}>
                  <option value="">Choose one…</option>
                  {courses.map((c) => <option key={c}>{c}</option>)}
                  <option value="__other">Other…</option>
                </select>
              )}
            </Field>
          </div>
        ) : (
          <div className="card card-pad" style={{ background: 'var(--surface-2)', boxShadow: 'none' }}>
            <dl className="kv">
              <dt>Name</dt><dd>{user?.name}</dd>
              <dt>Student ID</dt><dd>{user?.student_id || '—'}</dd>
              <dt>Course</dt><dd>{user?.course || '—'}{user?.year ? ` · ${user.year}` : ''}</dd>
            </dl>
            <div className="hint" style={{ marginTop: 10, fontSize: 12.5, color: 'var(--ink-3)' }}>The slip uses your profile. Change it under Profile.</div>
          </div>
        )}
        <div className="hint" style={{ fontSize: 12.5, color: 'var(--ink-3)' }}>
          <Icon name="info" width={14} height={14} style={{ verticalAlign: '-2px', marginRight: 4 }} />
          Printing a slip reserves one copy until the library staff marks it returned.
        </div>
      </form>
    </Modal>
  );
}
