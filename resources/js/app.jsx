import '@fontsource-variable/inter';
import '@fontsource-variable/source-serif-4';
import '../css/app.css';
import React, { useCallback, useEffect, useState } from 'react';
import ReactDOM from 'react-dom/client';
import { authApi, session, settingsApi, setupApi, whenSessionExpires } from './lib/api';
import { Icon, LogoTile, Spinner, UiProvider } from './components/ui';
import Welcome, { SetupScreen } from './pages/Welcome';
import CatalogApp from './pages/catalog/CatalogApp';
import AdminApp from './pages/admin/AdminApp';

const GUEST_KEY = 'opac_guest';
const parseHash = () => window.location.hash.replace(/^#\/?/, '').split('/').filter(Boolean);
const isKiosk = new URLSearchParams(window.location.search).has('kiosk');

function App() {
  const [boot, setBoot] = useState(null);
  const [bootError, setBootError] = useState('');
  const [settings, setSettings] = useState(null);
  const [user, setUser] = useState(null);
  const [checking, setChecking] = useState(Boolean(session.token));
  const [guest, setGuest] = useState(isKiosk || sessionStorage.getItem(GUEST_KEY) === '1');
  const [route, setRoute] = useState(parseHash());

  useEffect(() => {
    const onHash = () => setRoute(parseHash());
    window.addEventListener('hashchange', onHash);
    whenSessionExpires(() => setUser(null));
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  const start = useCallback(() => {
    setBootError('');
    setupApi.status()
      .then((s) => { setBoot(s); setSettings((prev) => ({ ...s.settings, ...prev })); })
      .catch((e) => setBootError(e.message));
    if (session.token) {
      authApi.me().then(setUser).catch(() => session.set(null)).finally(() => setChecking(false));
    }
  }, []);
  useEffect(start, [start]);

  // the librarian gets every setting, everyone else only the public ones
  useEffect(() => {
    if (user?.role === 'admin') settingsApi.get().then(setSettings).catch(() => {});
  }, [user?.role]);

  useEffect(() => {
    document.title = settings?.library_name ? `${settings.library_name} · OPAC` : 'USTP Library OPAC';
  }, [settings?.library_name]);

  const go = useCallback((...parts) => {
    const base = user?.role === 'admin' ? ['admin'] : [];
    window.location.hash = `/${[...base, ...parts].join('/')}`;
  }, [user?.role]);

  function signedIn({ token, user: who }) {
    session.set(token);
    setUser(who);
    setGuest(false);
    sessionStorage.removeItem(GUEST_KEY);
    window.location.hash = who.role === 'admin' ? '/admin/dashboard' : '/catalog';
  }

  async function signOut() {
    try { await authApi.logout(); } catch { /* token may be gone already */ }
    session.set(null);
    setUser(null);
    // a kiosk always falls back to the guest catalog
    setGuest(isKiosk);
    if (!isKiosk) sessionStorage.removeItem(GUEST_KEY);
    window.location.hash = '';
  }

  function browseAsGuest() {
    sessionStorage.setItem(GUEST_KEY, '1');
    setGuest(true);
    window.location.hash = '/catalog';
  }

  if (bootError) {
    return (
      <div className="welcome-form" style={{ minHeight: '100%' }}>
        <div className="auth-card stack" style={{ textAlign: 'center', justifyItems: 'center' }}>
          <LogoTile size={64} />
          <h2>Cannot reach the catalog</h2>
          <p className="muted">{bootError}</p>
          <button className="btn btn-primary" onClick={start}><Icon name="refresh" />Try again</button>
        </div>
      </div>
    );
  }

  if (!boot || checking) {
    return (
      <div style={{ height: '100%', display: 'grid', placeItems: 'center', background: 'var(--navy)' }}>
        <div style={{ display: 'grid', justifyItems: 'center', gap: 18, color: '#fff' }}>
          <LogoTile size={84} />
          <Spinner />
        </div>
      </div>
    );
  }

  if (boot.needs_setup) {
    return <SetupScreen settings={settings} onDone={(res) => { setBoot({ ...boot, needs_setup: false }); signedIn(res); }} />;
  }

  if (user?.role === 'admin') {
    return (
      <AdminApp
        user={user}
        settings={settings}
        route={route[0] === 'admin' ? route.slice(1) : []}
        go={go}
        onSignOut={signOut}
        onSettings={setSettings}
      />
    );
  }

  if (user || guest) {
    return (
      <CatalogApp
        user={user}
        settings={settings}
        route={route}
        go={go}
        kiosk={isKiosk}
        onSignOut={signOut}
        onSignIn={() => { setGuest(false); sessionStorage.removeItem(GUEST_KEY); window.location.hash = ''; }}
        onUserUpdated={setUser}
      />
    );
  }

  return <Welcome settings={settings} onSignedIn={signedIn} onGuest={browseAsGuest} />;
}

ReactDOM.createRoot(document.getElementById('app')).render(
  <React.StrictMode>
    <UiProvider>
      <App />
    </UiProvider>
  </React.StrictMode>
);
