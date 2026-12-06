import React, { useEffect, useRef, useState } from 'react';
import { slipsApi } from '../../lib/api';
import { printSlip, viewSlip } from '../../lib/desktop';
import { formatDate } from '../../lib/util';
import { Empty, Icon, Pager, Spinner, useUi } from '../../components/ui';
import { PageHead } from './AdminApp';

export default function Slips() {
  const [q, setQ] = useState('');
  const [status, setStatus] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const { toast } = useUi();
  const reqId = useRef(0);
  const params = { q: q.trim(), status, from, to };

  function load(page = 1) {
    const id = ++reqId.current;
    setError('');
    slipsApi.list({ ...params, page, per_page: 20 })
      .then((r) => id === reqId.current && setData(r))
      .catch((e) => id === reqId.current && setError(e.message));
  }

  useEffect(() => {
    const t = setTimeout(() => load(1), q ? 260 : 0);
    return () => clearTimeout(t);
  }, [q, status, from, to]);

  async function markReturned(slip) {
    try {
      const next = await slipsApi.returned(slip.print_transaction_id);
      setData((d) => ({ ...d, data: d.data.map((s) => (s.print_transaction_id === next.print_transaction_id ? next : s)) }));
      toast('Marked returned. The copy is back on the shelf.');
    } catch (e) { toast(e.message, 'error'); }
  }

  async function reprint(slip) {
    try {
      const res = await printSlip(slip.print_url);
      if (res?.ok === false) toast(res.message || 'The printer did not take the slip.', 'error');
      else toast(`Slip ${slip.slip_number} sent to the printer.`);
    } catch (e) { toast(e.message, 'error'); }
  }

  async function exportCsv() {
    try {
      const blob = await slipsApi.exportCsv(params);
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = `reference-slips-${new Date().toISOString().slice(0, 10)}.csv`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 2000);
    } catch (e) { toast(e.message, 'error'); }
  }

  const filtered = Boolean(q || status || from || to);

  return (
    <>
      <PageHead title="Reference slips" sub="Every A7 slip printed at the desk, on kiosks or by students.">
        <button className="btn" onClick={exportCsv}><Icon name="download" />Export CSV</button>
      </PageHead>
      <div className="main-body">
        <div className="toolbar">
          <div className="input-icon"><Icon name="search" /><input className="input" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Slip no., name, student ID, course, title…" aria-label="Search slips" /></div>
          <div className="row-wrap">
            {[['', 'All'], ['out', 'Not returned'], ['returned', 'Returned']].map(([k, l]) => (
              <button key={k} className={`chip ${status === k ? 'on' : ''}`} onClick={() => setStatus(k)}>{l}</button>
            ))}
          </div>
          <div className="row" style={{ gap: 6 }}>
            <input className="input" type="date" value={from} onChange={(e) => setFrom(e.target.value)} style={{ width: 150, height: 34 }} aria-label="From date" />
            <span className="muted">to</span>
            <input className="input" type="date" value={to} onChange={(e) => setTo(e.target.value)} style={{ width: 150, height: 34 }} aria-label="To date" />
            {filtered && <button className="btn btn-sm btn-ghost" onClick={() => { setQ(''); setStatus(''); setFrom(''); setTo(''); }}>Clear</button>}
          </div>
        </div>

        <div className="card">
          {error && <Empty icon="alert" title="Could not load slips">{error}</Empty>}
          {!data && !error && <Spinner />}
          {data && data.data.length === 0 && <Empty icon="slip" title={filtered ? 'No slips match these filters' : 'No slips printed yet'} />}
          {data && data.data.length > 0 && (
            <div className="table-wrap">
              <table className="table">
                <thead><tr><th>Slip No.</th><th>Book</th><th>Borrower</th><th>Printed</th><th>Status</th><th style={{ textAlign: 'right' }}>Actions</th></tr></thead>
                <tbody>
                  {data.data.map((s) => (
                    <tr key={s.print_transaction_id}>
                      <td className="mono nowrap" style={{ fontSize: 12.5 }}>{s.slip_number}</td>
                      <td style={{ maxWidth: 280 }}>
                        <div className="t-title ellipsis">{s.book?.title || 'Removed book'}</div>
                        <div className="t-sub ellipsis">{s.copy?.location || s.book?.call_number || s.material_type}</div>
                      </td>
                      <td style={{ maxWidth: 220 }}>
                        <div className="ellipsis" style={{ fontWeight: 600 }}>{s.requester_name || s.user?.name || 'Walk-in'}</div>
                        <div className="t-sub ellipsis">{[s.student_id, s.course, s.year].filter(Boolean).join(' · ') || (s.user ? 'Signed-in student' : 'Guest')}</div>
                      </td>
                      <td className="nowrap t-sub">{formatDate(s.printed_at)}</td>
                      <td>{s.returned_at
                        ? <span className="badge badge-green" title={formatDate(s.returned_at)}>Returned</span>
                        : <span className="badge badge-amber"><span className="dot" />Out</span>}</td>
                      <td>
                        <div className="actions">
                          {!s.returned_at && <button className="btn btn-sm" onClick={() => markReturned(s)}><Icon name="undo" />Returned</button>}
                          <button className="icon-btn" onClick={() => viewSlip(s.print_url)} title="View slip" aria-label="View slip"><Icon name="eye" /></button>
                          <button className="icon-btn" onClick={() => reprint(s)} title="Print again" aria-label="Print again"><Icon name="printer" /></button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <Pager meta={data} onPage={load} />
        </div>
      </div>
    </>
  );
}
