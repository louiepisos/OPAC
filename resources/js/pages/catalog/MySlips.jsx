import React, { useEffect, useState } from 'react';
import { slipsApi } from '../../lib/api';
import { printSlip, viewSlip } from '../../lib/desktop';
import { authorNames, formatDate } from '../../lib/util';
import { BookCover, Empty, Icon, Pager, Spinner, useUi } from '../../components/ui';

export default function MySlips() {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const { toast } = useUi();

  function load(page = 1) {
    slipsApi.mine({ page, per_page: 15 }).then(setData).catch((e) => setError(e.message));
  }
  useEffect(() => { load(); }, []);

  async function reprint(slip) {
    try {
      const res = await printSlip(slip.print_url);
      if (res?.ok === false) toast(res.message || 'The printer did not take the slip.', 'error');
    } catch (e) {
      toast(e.message, 'error');
    }
  }

  return (
    <div className="scroll">
      <div style={{ maxWidth: 1100, margin: '0 auto', padding: '32px 24px 48px' }}>
        <h1 className="serif" style={{ fontSize: 30, fontWeight: 600 }}>My history</h1>
        <p className="muted" style={{ marginBottom: 20 }}>Every book you requested with a reference slip. Print a slip again if you lost it.</p>
        <div className="card">
          {error && <Empty icon="alert" title="Could not load your slips">{error}</Empty>}
          {!data && !error && <Spinner />}
          {data && data.data.length === 0 && (
            <Empty icon="slip" title="No slips yet">Find a book in the catalog and press “Request & print slip”.</Empty>
          )}
          {data && data.data.length > 0 && (
            <div className="table-wrap">
              <table className="table">
                <thead><tr><th>Book</th><th>Slip No.</th><th>Printed</th><th>Status</th><th /></tr></thead>
                <tbody>
                  {data.data.map((s) => (
                    <tr key={s.print_transaction_id}>
                      <td>
                        <div className="book-row">
                          {s.book && <BookCover book={s.book} />}
                          <div style={{ minWidth: 0 }}>
                            <div className="t-title ellipsis" style={{ maxWidth: 320 }}>{s.book?.title || 'Removed book'}</div>
                            <div className="t-sub ellipsis" style={{ maxWidth: 320 }}>{authorNames(s.book)}</div>
                          </div>
                        </div>
                      </td>
                      <td className="mono nowrap">{s.slip_number}</td>
                      <td className="nowrap">{formatDate(s.printed_at)}</td>
                      <td>{s.returned_at ? <span className="badge badge-green">Returned</span> : <span className="badge badge-amber"><span className="dot" />Borrowed</span>}</td>
                      <td>
                        <div className="actions">
                          <button className="btn btn-sm btn-ghost" onClick={() => viewSlip(s.print_url)}><Icon name="eye" />View</button>
                          <button className="btn btn-sm" onClick={() => reprint(s)}><Icon name="printer" />Print</button>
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
    </div>
  );
}
