import React, { useState } from 'react';
import { authApi } from '../../lib/api';
import { courseList, initials } from '../../lib/util';
import { Alert, Field, Icon, useUi } from '../../components/ui';

export default function Profile({ user, settings, onUpdated }) {
  const [f, setF] = useState({ name: user.name || '', email: user.email || '', student_id: user.student_id || '', course: user.course || '', year: user.year || '' });
  const [pw, setPw] = useState({ current_password: '', password: '', password_confirmation: '' });
  const [err, setErr] = useState('');
  const [pwErr, setPwErr] = useState('');
  const [busy, setBusy] = useState(false);
  const { toast } = useUi();
  const courses = courseList(settings);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });

  async function save(e) {
    e.preventDefault();
    setErr('');
    setBusy(true);
    try {
      onUpdated(await authApi.update(f));
      toast('Profile saved.');
    } catch (e2) {
      setErr(e2.message);
    } finally {
      setBusy(false);
    }
  }

  async function changePw(e) {
    e.preventDefault();
    setPwErr('');
    try {
      await authApi.password(pw);
      setPw({ current_password: '', password: '', password_confirmation: '' });
      toast('Password changed.');
    } catch (e2) {
      setPwErr(e2.message);
    }
  }

  return (
    <div className="scroll">
      <div style={{ maxWidth: 760, margin: '0 auto', padding: '32px 24px 48px' }} className="stack">
        <div className="row" style={{ gap: 16 }}>
          <span className="avatar avatar-lg">{initials(user.name)}</span>
          <div>
            <h1 className="serif" style={{ fontSize: 28, fontWeight: 600 }}>{user.name}</h1>
            <div className="muted">{[user.student_id, user.course, user.year].filter(Boolean).join(' · ') || user.email}</div>
          </div>
        </div>

        <form className="card" onSubmit={save}>
          <div className="card-head"><h3>Your details</h3><span className="sub">Printed on your slips</span></div>
          <div className="card-pad stack">
            <Alert>{err}</Alert>
            <div className="form-grid">
              <Field label="Full name" className="span-2"><input className="input" value={f.name} onChange={set('name')} required /></Field>
              <Field label="Email"><input className="input" type="email" value={f.email} onChange={set('email')} required /></Field>
              <Field label="Student ID"><input className="input" value={f.student_id} onChange={set('student_id')} /></Field>
              <Field label="College / Course">
                {courses.length ? (
                  <select className="input" value={f.course} onChange={set('course')}>
                    <option value="">—</option>
                    {[...new Set([...courses, f.course].filter(Boolean))].map((c) => <option key={c}>{c}</option>)}
                  </select>
                ) : <input className="input" value={f.course} onChange={set('course')} />}
              </Field>
              <Field label="Year level">
                <select className="input" value={f.year} onChange={set('year')}>
                  <option value="">—</option>
                  {[...new Set(['1st Year', '2nd Year', '3rd Year', '4th Year', '5th Year', 'Graduate', f.year].filter(Boolean))].map((y) => <option key={y}>{y}</option>)}
                </select>
              </Field>
            </div>
            <div><button className="btn btn-primary" disabled={busy}><Icon name="check" />Save details</button></div>
          </div>
        </form>

        <form className="card" onSubmit={changePw}>
          <div className="card-head"><h3>Change password</h3></div>
          <div className="card-pad stack">
            <Alert>{pwErr}</Alert>
            <div className="form-grid">
              <Field label="Current password" className="span-2"><input className="input" type="password" value={pw.current_password} onChange={(e) => setPw({ ...pw, current_password: e.target.value })} required autoComplete="current-password" /></Field>
              <Field label="New password"><input className="input" type="password" value={pw.password} onChange={(e) => setPw({ ...pw, password: e.target.value })} required minLength={6} autoComplete="new-password" /></Field>
              <Field label="Repeat new password"><input className="input" type="password" value={pw.password_confirmation} onChange={(e) => setPw({ ...pw, password_confirmation: e.target.value })} required minLength={6} autoComplete="new-password" /></Field>
            </div>
            <div><button className="btn"><Icon name="key" />Change password</button></div>
          </div>
        </form>
      </div>
    </div>
  );
}
