import React, { useEffect, useRef, useState } from 'react';
import { initials } from '../../lib/util';
import { Icon, LogoTile } from '../../components/ui';
import Catalog from './Catalog';
import MySlips from './MySlips';
import Favorites from './Favorites';
import Profile from './Profile';

const IDLE_MS = 3 * 60 * 1000;

// what students and guests (and kiosk pcs) see
export default function CatalogApp({ user, settings, route, go, onSignOut, onSignIn, onUserUpdated, kiosk }) {
  // 'my-slips' is the old name of the history page
  const wanted = route[0] === 'my-slips' ? 'history' : route[0];
  const page = user && ['favorites', 'history', 'profile'].includes(wanted) ? wanted : 'catalog';
  const [resetKey, setResetKey] = useState(0);
  const timer = useRef(null);

  // on a shared kiosk, go back to a clean catalog after 3 quiet minutes
  useEffect(() => {
    if (!kiosk) return undefined;
    const bump = () => {
      clearTimeout(timer.current);
      timer.current = setTimeout(() => {
        if (user) onSignOut();
        go('catalog');
        setResetKey((k) => k + 1);
      }, IDLE_MS);
    };
    const events = ['pointerdown', 'keydown', 'wheel', 'touchstart'];
    events.forEach((e) => window.addEventListener(e, bump, { passive: true }));
    bump();
    return () => { clearTimeout(timer.current); events.forEach((e) => window.removeEventListener(e, bump)); };
  }, [kiosk, user]);

  const nav = [['catalog', 'Catalog', 'search']];
  if (user && user.role !== 'admin') nav.push(['favorites', 'Favorites', 'heart'], ['history', 'My history', 'history'], ['profile', 'Profile', 'user']);

  return (
    <div className="app-col">
      <header className="topbar">
        <button className="brand" onClick={() => go('catalog')}>
          <LogoTile size={38} />
          <div>
            <b>{settings?.library_name || 'University Library'}</b>
            <span>USTP Online Public Access Catalog</span>
          </div>
        </button>
        <nav className="topnav">
          {nav.map(([id, label, icon]) => (
            <button key={id} className={page === id ? 'on' : ''} onClick={() => go(id)}><Icon name={icon} /><span>{label}</span></button>
          ))}
        </nav>
        <div className="who">
          {user ? (
            <>
              <span className="avatar" title={user.name}>{initials(user.name)}</span>
              <button className="btn btn-sm" onClick={onSignOut}><Icon name="logout" />Sign out</button>
            </>
          ) : (
            <button className="btn btn-sm btn-gold" onClick={onSignIn}><Icon name="login" />Sign in</button>
          )}
        </div>
      </header>
      {page === 'catalog' && <Catalog user={user} settings={settings} onNeedSignIn={onSignIn} resetKey={resetKey} />}
      {page === 'favorites' && <Favorites user={user} settings={settings} go={go} />}
      {page === 'history' && <MySlips />}
      {page === 'profile' && <Profile user={user} settings={settings} onUpdated={onUserUpdated} />}
    </div>
  );
}
