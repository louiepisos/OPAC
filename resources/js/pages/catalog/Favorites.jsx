import React, { useEffect, useState } from 'react';
import { favoritesApi } from '../../lib/api';
import { Empty, Icon, Spinner } from '../../components/ui';
import BookCard from '../../components/BookCard';
import { BookDetail } from './Catalog';

// the student's saved books
export default function Favorites({ user, settings, go }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [openId, setOpenId] = useState(null);

  function load(page = 1) {
    favoritesApi.list({ page, per_page: 48 })
      .then((r) => setData((prev) => (page === 1 || !prev ? r : { ...r, data: [...prev.data, ...r.data] })))
      .catch((e) => setError(e.message));
  }
  useEffect(() => { load(); }, []);

  // un-hearting a book takes it off this page
  function changed(next) {
    setData((d) => d && {
      ...d,
      data: Number(next.is_favorite) === 0
        ? d.data.filter((b) => b.book_id !== next.book_id)
        : d.data.map((b) => (b.book_id === next.book_id ? { ...b, ...next } : b)),
    });
  }

  return (
    <div className="scroll">
      <div style={{ maxWidth: 1180, margin: '0 auto', padding: '32px 24px 48px' }}>
        <h1 className="serif" style={{ fontSize: 30, fontWeight: 600 }}>My favorites</h1>
        <p className="muted" style={{ marginBottom: 22 }}>Books you saved with the heart. Check if a copy is on the shelf before you go.</p>
        {error && <Empty icon="alert" title="Could not load your favorites">{error}</Empty>}
        {!data && !error && <Spinner />}
        {data && data.data.length === 0 && (
          <div className="card">
            <Empty icon="heart" title="No favorites yet">
              Tap the <Icon name="heart" width={14} height={14} style={{ verticalAlign: '-2px' }} /> on any book to save it here.
              <div style={{ marginTop: 12 }}><button className="btn btn-primary" onClick={() => go('catalog')}><Icon name="search" />Browse the catalog</button></div>
            </Empty>
          </div>
        )}
        {data && data.data.length > 0 && (
          <div className="book-grid">
            {data.data.map((b) => <BookCard key={b.book_id} book={b} onOpen={setOpenId} canFavorite onChanged={changed} />)}
          </div>
        )}
        {data && data.current_page < data.last_page && (
          <div style={{ textAlign: 'center', marginTop: 24 }}><button className="btn" onClick={() => load(data.current_page + 1)}>Show more</button></div>
        )}
      </div>
      {openId && <BookDetail id={openId} user={user} settings={settings} onClose={() => setOpenId(null)} onChanged={changed} />}
    </div>
  );
}
