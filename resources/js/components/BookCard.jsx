import React, { useRef } from 'react';
import { favoritesApi } from '../lib/api';
import { authorNames, counts } from '../lib/util';
import { Availability, BookCover, Icon, RatingBadge, useUi } from './ui';

// add or remove a favorite. the screen updates right away,
// and goes back if the server says no.
export function useFavorite(onChanged) {
  const { toast } = useUi();
  const busy = useRef(false);
  return async function toggle(book) {
    if (busy.current) return;
    busy.current = true;
    const next = !(Number(book.is_favorite) > 0);
    onChanged?.({ book_id: book.book_id, is_favorite: next ? 1 : 0 });
    try {
      if (next) await favoritesApi.add(book.book_id);
      else await favoritesApi.remove(book.book_id);
      toast(next ? `Saved “${book.title}” to your favorites.` : 'Removed from your favorites.');
    } catch (e) {
      onChanged?.({ book_id: book.book_id, is_favorite: next ? 0 : 1 });
      toast(e.message, 'error');
    } finally {
      busy.current = false;
    }
  };
}

export default function BookCard({ book, onOpen, canFavorite, onChanged }) {
  const toggle = useFavorite(onChanged);
  const c = counts(book);
  const fav = Number(book.is_favorite) > 0;
  return (
    <div className="book-card">
      <button className="book-hit" onClick={() => onOpen(book.book_id)}>
        <BookCover book={book} />
        <div>
          <div className="bt clamp-2">{book.title}</div>
          <div className="ba ellipsis">{authorNames(book) || 'Unknown author'}</div>
          <div className="bm"><Availability available={c.available} total={c.total} /><RatingBadge book={book} /></div>
        </div>
      </button>
      {canFavorite && (
        <button
          className={`fav-btn ${fav ? 'on' : ''}`}
          onClick={() => toggle(book)}
          aria-pressed={fav}
          aria-label={fav ? `Remove ${book.title} from favorites` : `Save ${book.title} to favorites`}
          title={fav ? 'In your favorites' : 'Save to favorites'}
        >
          <Icon name="heart" />
        </button>
      )}
    </div>
  );
}
