import React from 'react';
import { initials } from '../../lib/util';
import { desktop } from '../../lib/desktop';
import { Icon, LogoTile, Stars } from '../../components/ui';
import Dashboard from './Dashboard';
import Books from './Books';
import Slips from './Slips';
import Authors from './Authors';
import People from './People';
import Settings from './Settings';

const NAV = [
  { group: 'Library' },
  { id: 'dashboard', label: 'Dashboard', icon: 'dashboard' },
  { id: 'books', label: 'Books & copies', icon: 'library' },
  { id: 'slips', label: 'Reference slips', icon: 'slip' },
  { group: 'Records' },
  { id: 'authors', label: 'Authors', icon: 'pen' },
  { id: 'people', label: 'Students & staff', icon: 'users' },
  { group: 'System' },
  { id: 'settings', label: 'Settings', icon: 'settings' },
];

export function PageHead({ title, sub, children }) {
  return (
    <div className="main-head">
      <div className="grow">
        <h1>{title}</h1>
        {sub && <p>{sub}</p>}
      </div>
      {children}
    </div>
  );
}

export default function AdminApp({ user, settings, route, go, onSignOut, onSettings }) {
  const page = NAV.some((n) => n.id === route[0]) ? route[0] : 'dashboard';
  const props = { user, settings, route, go, onSettings };

  return (
    <div className="shell">
      <aside className="side">
        <Stars />
        <div className="side-brand">
          <LogoTile size={42} />
          <div style={{ minWidth: 0 }}>
            <b className="ellipsis" style={{ display: 'block' }}>{settings?.library_name || 'University Library'}</b>
            <span>Librarian console</span>
          </div>
        </div>
        <nav className="side-nav">
          {NAV.map((n, i) => n.group
            ? <div key={i} className="side-label">{n.group}</div>
            : (
              <button key={n.id} className={`nav-item ${page === n.id ? 'on' : ''}`} onClick={() => go(n.id)}>
                <Icon name={n.icon} />{n.label}
              </button>
            ))}
          {desktop && (
            <button className="nav-item" onClick={() => desktop.openKiosk()} title="Opens the student catalog in its own full-screen window">
              <Icon name="monitor" />Open kiosk window
            </button>
          )}
        </nav>
        <div className="side-foot">
          <div className="side-user">
            <span className="avatar">{initials(user.name)}</span>
            <div style={{ minWidth: 0, flex: 1 }}>
              <b className="ellipsis" style={{ display: 'block' }}>{user.name}</b>
              <span>Librarian</span>
            </div>
            <button className="icon-btn" style={{ color: 'rgba(255,255,255,.7)' }} onClick={onSignOut} title="Sign out" aria-label="Sign out"><Icon name="logout" /></button>
          </div>
        </div>
      </aside>
      <main className="main" key={page}>
        {page === 'dashboard' && <Dashboard {...props} />}
        {page === 'books' && <Books {...props} />}
        {page === 'slips' && <Slips {...props} />}
        {page === 'authors' && <Authors {...props} />}
        {page === 'people' && <People {...props} />}
        {page === 'settings' && <Settings {...props} />}
      </main>
    </div>
  );
}
