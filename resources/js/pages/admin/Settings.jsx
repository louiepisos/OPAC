import React, { useEffect, useState } from 'react';
import { authApi, settingsApi, slipsApi } from '../../lib/api';
import { desktop } from '../../lib/desktop';
import { Alert, Field, Icon, Spinner, useUi } from '../../components/ui';
import { PageHead } from './AdminApp';

export default function Settings({ onSettings }) {
  const [s, setS] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [sample, setSample] = useState(null);
  const { toast } = useUi();

  useEffect(() => {
    settingsApi.get().then(setS).catch((e) => setError(e.message));
    slipsApi.list({ per_page: 1 }).then((r) => setSample(r.data[0] || null)).catch(() => {});
  }, []);

  const set = (k) => (e) => setS({ ...s, [k]: e.target.type === 'checkbox' ? (e.target.checked ? '1' : '0') : e.target.value });

  async function save(e) {
    e.preventDefault();
    setBusy(true); setError('');
    try {
      const next = await settingsApi.update({ ...s, allow_guest_slips: s.allow_guest_slips === '1' });
      setS(next);
      onSettings?.(next);
      toast('Settings saved.');
    } catch (e2) { setError(e2.message); } finally { setBusy(false); }
  }

  if (!s) return <><PageHead title="Settings" /><div className="main-body">{error ? <Alert>{error}</Alert> : <Spinner />}</div></>;

  return (
    <>
      <PageHead title="Settings" sub="The slip header, who may print, and this computer's printer.">
        <button className="btn btn-primary" form="settings-form" disabled={busy}><Icon name="check" />{busy ? 'Saving…' : 'Save settings'}</button>
      </PageHead>
      <div className="main-body">
        <form id="settings-form" onSubmit={save} className="settings-grid">
          <div className="stack">
            <Alert>{error}</Alert>
            <section className="card">
              <div className="card-head"><Icon name="slip" width={18} height={18} /><h3 className="grow">Reference assistance slip</h3><span className="badge badge-gold">A7 · 74 × 105 mm</span></div>
              <div className="card-pad form-grid">
                <Field label="Library name" className="span-2"><input className="input" value={s.library_name} onChange={set('library_name')} /></Field>
                <Field label="Campus" hint="Printed under the university name."><input className="input" value={s.campus_name} onChange={set('campus_name')} placeholder="Cagayan de Oro Campus" /></Field>
                <Field label="Document code"><input className="input mono" value={s.form_code} onChange={set('form_code')} /></Field>
                <Field label="Revision no."><input className="input" value={s.form_revision} onChange={set('form_revision')} /></Field>
                <Field label="Effective date"><input className="input" value={s.form_effective} onChange={set('form_effective')} placeholder="03.17.25" /></Field>
                <Field label="Campus list on the header" className="span-2"><input className="input" value={s.campuses} onChange={set('campuses')} /></Field>
                <Field label="Paper direction" className="span-2">
                  <div className="row-wrap">
                    {[['portrait', 'Portrait 74 × 105 mm'], ['landscape', 'Landscape 105 × 74 mm']].map(([k, l]) => (
                      <button type="button" key={k} className={`chip ${s.slip_orientation === k ? 'on' : ''}`} onClick={() => setS({ ...s, slip_orientation: k })}>{s.slip_orientation === k && <Icon name="check" width={14} height={14} />}{l}</button>
                    ))}
                  </div>
                </Field>
              </div>
            </section>

            <section className="card">
              <div className="card-head"><Icon name="users" width={18} height={18} /><h3 className="grow">Students & kiosks</h3></div>
              <div className="card-pad stack">
                <label className="check"><input type="checkbox" checked={s.allow_guest_slips === '1'} onChange={set('allow_guest_slips')} />Guests can print slips without an account (kiosk mode)</label>
                <Field label="College / course choices" hint="Separate with commas. Shown when signing up and when printing as a guest.">
                  <textarea className="input" rows={3} value={s.courses} onChange={set('courses')} />
                </Field>
              </div>
            </section>

            <section className="card">
              <div className="card-head"><Icon name="scan" width={18} height={18} /><h3 className="grow">ISBN lookup</h3></div>
              <div className="card-pad stack">
                <div className="muted" style={{ fontSize: 13.5 }}>Scanning an ISBN asks Open Library and Google Books for the title, authors, cover and call number. Without a key, Google allows only a few lookups per day for the whole school connection.</div>
                <Field label="Google Books API key (optional)" hint="Free: console.cloud.google.com → enable “Books API” → Credentials → Create API key. Paste it here.">
                  <input className="input mono" value={s.google_books_key || ''} onChange={set('google_books_key')} placeholder="AIza…" autoComplete="off" spellCheck={false} />
                </Field>
              </div>
            </section>

            <PasswordCard />
          </div>

          <div className="stack">
            <section className="card">
              <div className="card-head"><Icon name="eye" width={18} height={18} /><h3 className="grow">Slip preview</h3>{sample && <span className="sub mono">{sample.slip_number}</span>}</div>
              <div className="card-pad">
                {sample ? (
                  <div className="slip-thumb"><iframe title="Slip preview" key={s.slip_orientation} src={`${sample.print_url}#${s.slip_orientation}`} /></div>
                ) : (
                  <div className="muted">The preview appears after the first slip is printed. Save changes, then open any slip to see them.</div>
                )}
              </div>
            </section>
            {desktop ? <DesktopCard /> : (
              <Alert kind="info">Printer, Wi-Fi sharing and backup settings appear when this page is opened in the installed USTP Library OPAC app on the library computer.</Alert>
            )}
          </div>
        </form>
      </div>
    </>
  );
}

function PasswordCard() {
  const [pw, setPw] = useState({ current_password: '', password: '', password_confirmation: '' });
  const [err, setErr] = useState('');
  const { toast } = useUi();
  async function change() {
    setErr('');
    try {
      await authApi.password(pw);
      setPw({ current_password: '', password: '', password_confirmation: '' });
      toast('Password changed.');
    } catch (e) { setErr(e.message); }
  }
  return (
    <section className="card">
      <div className="card-head"><Icon name="key" width={18} height={18} /><h3 className="grow">Your password</h3></div>
      <div className="card-pad stack">
        <Alert>{err}</Alert>
        <div className="form-grid">
          <Field label="Current password" className="span-2"><input className="input" type="password" value={pw.current_password} onChange={(e) => setPw({ ...pw, current_password: e.target.value })} autoComplete="current-password" /></Field>
          <Field label="New password"><input className="input" type="password" value={pw.password} onChange={(e) => setPw({ ...pw, password: e.target.value })} autoComplete="new-password" /></Field>
          <Field label="Repeat new password"><input className="input" type="password" value={pw.password_confirmation} onChange={(e) => setPw({ ...pw, password_confirmation: e.target.value })} autoComplete="new-password" /></Field>
        </div>
        <div><button type="button" className="btn" onClick={change} disabled={!pw.current_password || !pw.password}>Change password</button></div>
      </div>
    </section>
  );
}

// only inside the installed windows app
function DesktopCard() {
  const [cfg, setCfg] = useState(null);
  const [printers, setPrinters] = useState([]);
  const [urls, setUrls] = useState([]);
  const [note, setNote] = useState('');
  const { toast } = useUi();

  useEffect(() => {
    desktop.getConfig().then(setCfg);
    desktop.getPrinters().then(setPrinters);
    desktop.lanUrls().then(setUrls);
  }, []);

  async function update(patch) {
    const next = await desktop.setConfig(patch);
    setCfg(next);
    if (next.restartNeeded) setNote('Restart the app to apply the network change.');
    else toast('Saved on this computer.');
  }

  if (!cfg) return <Spinner />;

  return (
    <>
      <section className="card">
        <div className="card-head"><Icon name="printer" width={18} height={18} /><h3 className="grow">Slip printer on this computer</h3></div>
        <div className="card-pad stack">
          <Field label="Printer" hint="Load A7 paper (74 × 105 mm) in this printer. The app sends that exact size.">
            <select className="input" value={cfg.printer || ''} onChange={(e) => update({ printer: e.target.value })}>
              <option value="">Windows default printer</option>
              {printers.map((p) => <option key={p.name} value={p.name}>{p.displayName || p.name}{p.isDefault ? ' (default)' : ''}</option>)}
            </select>
          </Field>
          <label className="check"><input type="checkbox" checked={!!cfg.silent} onChange={(e) => update({ silent: e.target.checked })} />Print straight to the printer (no print dialog)</label>
          <label className="check"><input type="checkbox" checked={cfg.autoPrint !== false} onChange={(e) => update({ autoPrint: e.target.checked })} />Print automatically as soon as a slip is requested</label>
          <Field label="Copies of each slip">
            <select className="input" style={{ width: 120 }} value={cfg.copies || 1} onChange={(e) => update({ copies: Number(e.target.value) })}>
              {[1, 2, 3].map((n) => <option key={n} value={n}>{n}</option>)}
            </select>
          </Field>
        </div>
      </section>

      <section className="card">
        <div className="card-head"><Icon name="wifi" width={18} height={18} /><h3 className="grow">Share with other library PCs</h3></div>
        <div className="card-pad stack">
          <label className="check"><input type="checkbox" checked={!!cfg.lan} onChange={(e) => update({ lan: e.target.checked })} />Let kiosk and student PCs on the same network open the catalog</label>
          {cfg.lan && urls.length > 0 && (
            <div className="alert alert-info"><Icon name="info" /><div>On the other PCs, open a browser and go to:<br />{urls.map((u) => <b key={u} className="mono" style={{ display: 'block' }}>{u}</b>)}<span style={{ fontSize: 12.5 }}>Windows may ask to allow access through the firewall the first time. Choose Private networks.</span></div></div>
          )}
          {note && <Alert kind="warn">{note}</Alert>}
        </div>
      </section>

      <BackupCard />
      <StartupCard />
    </>
  );
}

// daily backups into google drive (via google drive for desktop), and restore
function BackupCard() {
  const [st, setSt] = useState(null);
  const [busy, setBusy] = useState('');
  const { toast } = useUi();

  const refresh = () => desktop.backupStatus().then(setSt);
  useEffect(() => { refresh(); }, []);

  async function run(kind, fn) {
    setBusy(kind);
    try { return await fn(); } finally { setBusy(''); }
  }

  async function backupNow() {
    const res = await run('backup', () => desktop.backupNow());
    if (res?.ok) toast(st?.inGoogleDrive ? 'Backup saved. Google Drive is uploading it.' : 'Backup saved.');
    else if (res?.message) toast(res.message, 'error');
    refresh();
  }

  async function restore() {
    const res = await run('restore', () => desktop.restoreDatabase());
    if (res?.ok) toast(`Backup restored: ${res.books} books. Sign in again.`);
    else if (res?.message) toast(res.message, 'error');
  }

  if (!st) return <Spinner />;
  const last = st.lastBackupAt ? new Date(st.lastBackupAt) : null;

  return (
    <section className="card">
      <div className="card-head"><Icon name="database" width={18} height={18} /><h3 className="grow">Backups & restore</h3>{st.inGoogleDrive && <span className="badge badge-green"><span className="dot" />Google Drive</span>}</div>
      <div className="card-pad stack">
        {st.inGoogleDrive && (
          <Alert kind="ok">Backups go to your Google Drive. Google Drive for desktop uploads them by itself, even later if the internet is down now.</Alert>
        )}
        {!st.googleDrive && (
          <div className="alert alert-info">
            <Icon name="info" />
            <div>
              <b>Keep backups in Google Drive</b>
              <ol style={{ margin: '6px 0 8px', paddingLeft: 18 }}>
                <li>Install <b>Google Drive for desktop</b> (free) on this computer.</li>
                <li>Sign in with the library's Google account. Google Drive shows up as a <b>G:</b> drive.</li>
                <li>Come back here and press <b>Check again</b>.</li>
              </ol>
              <div className="row-wrap">
                <a className="btn btn-sm btn-primary" href="https://www.google.com/drive/download/" target="_blank" rel="noreferrer"><Icon name="external" />Get Google Drive for desktop</a>
                <button type="button" className="btn btn-sm" onClick={refresh}><Icon name="refresh" />Check again</button>
              </div>
            </div>
          </div>
        )}
        {st.googleDrive && !st.inGoogleDrive && (
          <div className="alert alert-warn">
            <Icon name="info" />
            <div>
              Google Drive is on this computer ({st.googleDrive}) but backups are going somewhere else.
              <div style={{ marginTop: 8 }}>
                <button type="button" className="btn btn-sm btn-primary" onClick={() => desktop.useGoogleDrive().then(setSt)}>Back up to Google Drive</button>
              </div>
            </div>
          </div>
        )}

        <Field label="Backup folder" hint={st.folder && !st.folderExists ? 'This folder is not available right now (Google Drive signed out, or a flash drive unplugged).' : `Keeps the newest ${st.keep} daily backups.`}>
          <div className="lookup-row">
            <input className="input mono" readOnly value={st.folder || 'Not chosen yet'} style={{ fontSize: 12.5 }} />
            <button type="button" className="btn" onClick={() => desktop.chooseBackupFolder().then(setSt)}><Icon name="folder" />Change…</button>
          </div>
        </Field>
        <label className="check"><input type="checkbox" checked={st.autoBackup} onChange={(e) => desktop.setAutoBackup(e.target.checked).then(setSt)} />Back up automatically once a day while the app is open</label>

        <div className="muted" style={{ fontSize: 13 }}>
          {st.lastBackupError
            ? <span style={{ color: 'var(--red)' }}>{st.lastBackupError}</span>
            : last ? <>Last backup: <b>{last.toLocaleString('en-PH', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}</b>{st.count ? ` · ${st.count} saved` : ''}</> : 'No backup yet.'}
        </div>

        <div className="row-wrap">
          <button type="button" className="btn btn-primary" onClick={backupNow} disabled={Boolean(busy)}><Icon name="download" />{busy === 'backup' ? 'Backing up…' : 'Back up now'}</button>
          <button type="button" className="btn btn-danger" onClick={restore} disabled={Boolean(busy)}><Icon name="undo" />{busy === 'restore' ? 'Restoring…' : 'Restore from a backup…'}</button>
          {st.folder && st.folderExists && <button type="button" className="btn btn-ghost" onClick={() => desktop.openBackupFolder()}><Icon name="folder" />Open backup folder</button>}
        </div>
        <div className="t-sub muted">Restoring replaces all books, accounts and slips with the backup. The data you have now is kept as a copy first. Also use it to move the catalog to another computer. · Version {desktop.version}</div>
      </div>
    </section>
  );
}

function StartupCard() {
  const [st, setSt] = useState(null);
  const { toast } = useUi();
  useEffect(() => { desktop.getStartup().then(setSt); }, []);
  if (!st) return null;
  return (
    <section className="card">
      <div className="card-head"><Icon name="monitor" width={18} height={18} /><h3 className="grow">Startup</h3></div>
      <div className="card-pad stack">
        <label className="check">
          <input type="checkbox" checked={st.enabled} disabled={!st.supported}
            onChange={(e) => desktop.setStartup(e.target.checked).then((next) => { setSt(next); toast(next.enabled ? 'OPAC will open when Windows starts.' : 'OPAC will not open by itself.'); })} />
          Open OPAC when this computer starts
        </label>
        <div className="t-sub muted">{st.supported ? 'Kiosk and student PCs need this computer and app running, so turning this on means nobody has to remember.' : 'Only works in the installed app.'}</div>
      </div>
    </section>
  );
}
