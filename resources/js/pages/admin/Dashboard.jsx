import React, { useEffect, useState } from 'react';
import { statsApi } from '../../lib/api';
import { relativeDay } from '../../lib/util';
import { Empty, Icon, RatingStars, Spinner } from '../../components/ui';
import { PageHead } from './AdminApp';

export default function Dashboard({ user, go }) {
  const [s, setS] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => { statsApi.get().then(setS).catch((e) => setError(e.message)); }, []);

  const hour = new Date().getHours();
  const hello = hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening';
  const today = new Date().toLocaleDateString('en-PH', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' });

  return (
    <>
      <PageHead title={`${hello}, ${user.name.split(' ')[0]}`} sub={today}>
        <button className="btn" onClick={() => go('slips')}><Icon name="slip" />Slips</button>
        <button className="btn btn-primary" onClick={() => go('books', 'new')}><Icon name="plus" />Add a book</button>
      </PageHead>
      <div className="main-body">
        {error && <Empty icon="alert" title="Could not load the numbers">{error}</Empty>}
        {!s && !error && <Spinner />}
        {s && <DashboardBody s={s} go={go} />}
      </div>
    </>
  );
}

function DashboardBody({ s, go }) {
  const max = Math.max(1, ...s.daily.map((d) => d.total));
  const todayKey = new Date().toLocaleDateString('en-CA');
  const topMax = Math.max(1, ...s.top_books.map((b) => b.total));
  const shelfPct = s.total_copies ? Math.round((s.available_copies / s.total_copies) * 100) : 0;

  const cards = [
    { label: 'Titles in catalog', value: s.total_books, sub: `${s.total_copies} physical copies`, icon: 'library', bg: '#E6E5F4', fg: 'var(--navy-2)', to: 'books' },
    { label: 'Copies on the shelf', value: s.available_copies, sub: `${shelfPct}% of all copies`, icon: 'book', bg: 'var(--green-soft)', fg: 'var(--green)', to: 'books' },
    { label: 'Out on slips', value: s.out_copies, sub: `${s.open_slips} ${s.open_slips === 1 ? 'slip' : 'slips'} not returned`, icon: 'undo', bg: 'var(--amber-soft)', fg: 'var(--amber)', to: 'slips' },
    { label: 'Slips today', value: s.slips_today, sub: `${s.slips_month} this month`, icon: 'printer', bg: 'var(--gold-soft)', fg: '#7A5200', to: 'slips' },
  ];

  return (
    <div className="page-in">
      <div className="stats">
        {cards.map((c) => (
          <button key={c.label} className="card stat" style={{ textAlign: 'left', border: '1px solid var(--line)' }} onClick={() => go(c.to)}>
            <span className="ic" style={{ background: c.bg, color: c.fg }}><Icon name={c.icon} /></span>
            <div>
              <div className="v">{c.value.toLocaleString()}</div>
              <div className="l">{c.label}</div>
              <div className="s">{c.sub}</div>
            </div>
          </button>
        ))}
      </div>

      <div className="dash-grid">
        <section className="card">
          <div className="card-head"><h3 className="grow">Slips printed, last 14 days</h3><span className="sub">{s.daily.reduce((a, d) => a + d.total, 0)} total</span></div>
          <div className="card-pad">
            <div className="bars" role="img" aria-label="Slips printed per day for the last 14 days">
              {s.daily.map((d) => {
                const date = new Date(`${d.day}T00:00:00`);
                return (
                  <div key={d.day} className={`b ${d.total ? 'has' : ''} ${d.day === todayKey ? 'today' : ''}`} title={`${date.toLocaleDateString('en-PH', { month: 'short', day: 'numeric' })}: ${d.total} slip${d.total === 1 ? '' : 's'}`}>
                    <i style={{ height: `${(d.total / max) * 100}%` }} />
                    <span>{date.toLocaleDateString('en-PH', { day: 'numeric' })}</span>
                  </div>
                );
              })}
            </div>
          </div>
        </section>

        <section className="card">
          <div className="card-head"><h3 className="grow">Most requested</h3></div>
          <div className="card-pad" style={{ paddingTop: 6, paddingBottom: 8 }}>
            {s.top_books.length === 0 ? <Empty icon="slip" title="No slips yet" /> : (
              <div className="rank">
                {s.top_books.map((b, i) => (
                  <div key={b.book_id} className="rank-row">
                    <span className="n">{i + 1}</span>
                    <div style={{ minWidth: 0 }}>
                      <div className="ellipsis" style={{ fontWeight: 600 }}>{b.title}</div>
                      <div className="meter"><i style={{ width: `${(b.total / topMax) * 100}%` }} /></div>
                    </div>
                    <b style={{ fontVariantNumeric: 'tabular-nums' }}>{b.total}</b>
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>

        <section className="card">
          <div className="card-head"><h3 className="grow">Latest slips</h3><button className="btn btn-sm btn-ghost" onClick={() => go('slips')}>See all<Icon name="right" /></button></div>
          {s.recent.length === 0 ? <Empty icon="slip" title="No slips printed yet" /> : (
            <table className="table">
              <tbody>
                {s.recent.map((r) => (
                  <tr key={r.id}>
                    <td style={{ maxWidth: 260 }}>
                      <div className="t-title ellipsis">{r.title}</div>
                      <div className="t-sub ellipsis">{r.requester || 'Walk-in'}{r.course ? ` · ${r.course}` : ''}</div>
                    </td>
                    <td className="t-sub nowrap">{relativeDay(r.printed_at)}</td>
                    <td style={{ textAlign: 'right' }}>{r.returned ? <span className="badge badge-green">Returned</span> : <span className="badge badge-amber">Out</span>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>

        <div className="stack" style={{ gap: 14, alignContent: 'start' }}>
          <section className="card">
            <div className="card-head"><h3 className="grow">Who uses the library</h3><span className="sub">by course</span></div>
            <div className="card-pad" style={{ paddingTop: 6, paddingBottom: 8 }}>
              {s.by_course.length === 0 ? <div className="muted" style={{ padding: '10px 0' }}>Shows up after the first slips.</div> : (
                <div className="rank">
                  {s.by_course.map((c) => (
                    <div key={c.course} className="rank-row" style={{ gridTemplateColumns: '1fr auto' }}>
                      <div style={{ minWidth: 0 }}>
                        <div className="ellipsis" style={{ fontWeight: 600 }}>{c.course}</div>
                        <div className="meter"><i style={{ width: `${(c.total / Math.max(1, s.by_course[0].total)) * 100}%`, background: 'var(--gold)' }} /></div>
                      </div>
                      <b>{c.total}</b>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </section>
          <section className="card">
            <div className="card-head"><h3 className="grow">Top rated by students</h3><span className="sub">{s.total_ratings} rating{s.total_ratings === 1 ? '' : 's'}</span></div>
            <div className="card-pad" style={{ paddingTop: 6, paddingBottom: 8 }}>
              {s.top_rated.length === 0 ? <div className="muted" style={{ padding: '10px 0' }}>Shows up when students start rating books.</div> : (
                <div className="rank">
                  {s.top_rated.map((b) => (
                    <div key={b.book_id} className="rank-row" style={{ gridTemplateColumns: '1fr auto' }}>
                      <div style={{ minWidth: 0 }}>
                        <div className="ellipsis" style={{ fontWeight: 600 }}>{b.title}</div>
                        <div className="t-sub">{b.count} rating{b.count === 1 ? '' : 's'}</div>
                      </div>
                      <span className="row" style={{ gap: 6 }}><RatingStars value={b.avg} size={13} /><b>{b.avg.toFixed(1)}</b></span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </section>
          {s.out_of_copies.length > 0 && (
            <section className="card">
              <div className="card-head"><h3 className="grow">No copy left on the shelf</h3><span className="badge badge-red">{s.out_of_copies.length}</span></div>
              <div className="card-pad" style={{ paddingTop: 8, paddingBottom: 8 }}>
                {s.out_of_copies.map((b) => (
                  <div key={b.book_id} className="rank-row" style={{ gridTemplateColumns: '1fr auto' }}>
                    <span className="ellipsis">{b.title}</span><span className="t-sub">{b.total} out</span>
                  </div>
                ))}
              </div>
            </section>
          )}
        </div>
      </div>
    </div>
  );
}
