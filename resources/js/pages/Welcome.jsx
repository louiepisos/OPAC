import React, { useState } from 'react';
import { authApi, setupApi } from '../lib/api';
import { courseList } from '../lib/util';
import { Alert, Field, Icon, LogoTile, Stars } from '../components/ui';

function Art({ settings, setup }) {
  return (
    <section className="welcome-art">
      <Stars />
      <div className="welcome-brand">
        <LogoTile size={54} />
        <div>
          <b>{settings?.library_name || 'University Library'}</b>
          <span>{settings?.campus_name ? `USTP ${settings.campus_name}` : 'University of Science and Technology of Southern Philippines'}</span>
        </div>
      </div>
      <div className="welcome-copy">
        <div className="kicker">Online Public Access Catalog</div>
        <h1>{setup ? 'Set up the library catalog.' : 'Find the book. Print the slip. Get reading.'}</h1>
        <p>{setup
          ? 'This is the first time the catalog runs on this computer. Create the librarian account that will manage books, students and slips.'
          : 'Search every book in the library, see which shelf it is on and whether a copy is free, then print your reference assistance slip on the spot.'}</p>
      </div>
      <div className="welcome-points">
        <div><Icon name="search" />Search by title, author, subject, ISBN or call number</div>
        <div><Icon name="mapPin" />See the exact shelf location and free copies</div>
        <div><Icon name="printer" />Print the official A7 reference assistance slip</div>
        <div><Icon name="star" />Rate books, save favorites and keep your borrowing history</div>
      </div>
    </section>
  );
}

export function SetupScreen({ settings, onDone }) {
  const [f, setF] = useState({ library_name: settings?.library_name || 'University Library', campus_name: '', name: '', email: '', password: '', password_confirmation: '' });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });

  async function submit(e) {
    e.preventDefault();
    setError('');
    if (f.password.length < 8) return setError('Use at least 8 characters for the librarian password.');
    if (f.password !== f.password_confirmation) return setError('The two passwords do not match.');
    setBusy(true);
    try {
      onDone(await setupApi.create(f));
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="welcome">
      <Art settings={settings} setup />
      <section className="welcome-form">
        <form className="auth-card" onSubmit={submit}>
          <h2>First-time setup</h2>
          <p className="lead">You can change all of this later in Settings.</p>
          <div className="stack">
            <Alert>{error}</Alert>
            <div className="form-grid">
              <Field label="Library name" className="span-2"><input className="input" value={f.library_name} onChange={set('library_name')} required /></Field>
              <Field label="Campus" className="span-2" hint="Printed under the university name on every slip."><input className="input" value={f.campus_name} onChange={set('campus_name')} placeholder="e.g. Cagayan de Oro Campus" /></Field>
              <div className="section-title">Librarian account</div>
              <Field label="Full name" className="span-2"><input className="input" value={f.name} onChange={set('name')} required autoComplete="name" /></Field>
              <Field label="Email" className="span-2"><input className="input" type="email" value={f.email} onChange={set('email')} required autoComplete="username" /></Field>
              <Field label="Password"><input className="input" type="password" value={f.password} onChange={set('password')} required minLength={8} autoComplete="new-password" /></Field>
              <Field label="Repeat password"><input className="input" type="password" value={f.password_confirmation} onChange={set('password_confirmation')} required autoComplete="new-password" /></Field>
            </div>
            <button className="btn btn-primary btn-lg btn-block" disabled={busy}>{busy ? 'Setting up…' : 'Create librarian account'}</button>
          </div>
        </form>
      </section>
    </div>
  );
}

export default function Welcome({ settings, onSignedIn, onGuest }) {
  const [mode, setMode] = useState('signin');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [login, setLogin] = useState({ email: '', password: '' });
  const [reg, setReg] = useState({ first: '', last: '', email: '', student_id: '', course: '', year: '', password: '', password2: '' });
  const courses = courseList(settings);

  async function signIn(e) {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      onSignedIn(await authApi.login(login));
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function register(e) {
    e.preventDefault();
    setError('');
    if (reg.password !== reg.password2) return setError('The two passwords do not match.');
    setBusy(true);
    try {
      onSignedIn(await authApi.register({
        name: `${reg.first} ${reg.last}`.trim(),
        email: reg.email, password: reg.password,
        student_id: reg.student_id || null, course: reg.course || null, year: reg.year || null,
      }));
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  const r = (k) => (e) => setReg({ ...reg, [k]: e.target.value });

  return (
    <div className="welcome">
      <Art settings={settings} />
      <section className="welcome-form">
        <div className="auth-card">
          <h2>{mode === 'signin' ? 'Welcome back' : 'Create your account'}</h2>
          <p className="lead">{mode === 'signin' ? 'Sign in to request books and keep your slip history.' : 'Students and faculty can sign up in a minute.'}</p>

          <div className="tabs" role="tablist">
            <button role="tab" className={mode === 'signin' ? 'on' : ''} onClick={() => { setMode('signin'); setError(''); }}>Sign in</button>
            <button role="tab" className={mode === 'register' ? 'on' : ''} onClick={() => { setMode('register'); setError(''); }}>Sign up</button>
          </div>

          {mode === 'signin' ? (
            <form className="stack" onSubmit={signIn}>
              <Alert>{error}</Alert>
              <Field label="Email or student ID">
                <div className="input-icon"><Icon name="user" /><input className="input" value={login.email} onChange={(e) => setLogin({ ...login, email: e.target.value })} required autoFocus autoComplete="username" /></div>
              </Field>
              <Field label="Password">
                <div className="input-icon"><Icon name="key" /><input className="input" type="password" value={login.password} onChange={(e) => setLogin({ ...login, password: e.target.value })} required autoComplete="current-password" /></div>
              </Field>
              <button className="btn btn-primary btn-lg btn-block" disabled={busy}><Icon name="login" />{busy ? 'Signing in…' : 'Sign in'}</button>
            </form>
          ) : (
            <form className="stack" onSubmit={register}>
              <Alert>{error}</Alert>
              <div className="form-grid">
                <Field label="First name"><input className="input" value={reg.first} onChange={r('first')} required autoComplete="given-name" /></Field>
                <Field label="Last name"><input className="input" value={reg.last} onChange={r('last')} required autoComplete="family-name" /></Field>
                <Field label="Email" className="span-2"><input className="input" type="email" value={reg.email} onChange={r('email')} required autoComplete="email" /></Field>
                <Field label="Student ID"><input className="input" value={reg.student_id} onChange={r('student_id')} placeholder="2023-00123" /></Field>
                <Field label="Year level">
                  <select className="input" value={reg.year} onChange={r('year')}>
                    <option value="">—</option>
                    {['1st Year', '2nd Year', '3rd Year', '4th Year', '5th Year', 'Graduate'].map((y) => <option key={y}>{y}</option>)}
                  </select>
                </Field>
                <Field label="College / Course" className="span-2">
                  {courses.length ? (
                    <select className="input" value={reg.course} onChange={r('course')} required>
                      <option value="">Choose one…</option>
                      {courses.map((c) => <option key={c}>{c}</option>)}
                    </select>
                  ) : <input className="input" value={reg.course} onChange={r('course')} required />}
                </Field>
                <Field label="Password"><input className="input" type="password" value={reg.password} onChange={r('password')} required minLength={6} autoComplete="new-password" /></Field>
                <Field label="Repeat password"><input className="input" type="password" value={reg.password2} onChange={r('password2')} required minLength={6} autoComplete="new-password" /></Field>
              </div>
              <button className="btn btn-primary btn-lg btn-block" disabled={busy}>{busy ? 'Creating account…' : 'Create account'}</button>
            </form>
          )}

          <div className="divider">or</div>
          <button className="btn btn-lg btn-block" onClick={onGuest}><Icon name="search" />Browse the catalog as a guest</button>
        </div>
      </section>
    </div>
  );
}
