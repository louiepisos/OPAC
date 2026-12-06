// when this runs inside the installed windows app, the app gives us
// window.opacDesktop (see desktop/preload.cjs). in a normal browser it is missing.
export const desktop = typeof window !== 'undefined' ? window.opacDesktop || null : null;

// print on a7 paper. the desktop app sends the exact paper size to the printer;
// a browser opens the slip and shows its own print dialog.
export async function printSlip(url) {
  if (desktop) return desktop.printSlip({ url });
  const win = window.open(`${url}#print`, '_blank');
  if (!win) throw new Error('The browser blocked the slip window. Allow pop-ups for this site, then press Print again.');
  return { ok: true };
}

export function viewSlip(url) {
  if (desktop) return desktop.openSlip({ url });
  window.open(url, '_blank');
}
