// usTP library opac, the windows app.
// it starts a small php server (bundled, no xampp needed) with a sqlite
// database in the user's appdata folder, then shows the catalog in a window.
// it also prints reference slips on exact a7 paper (74 x 105 mm).

const { app, BrowserWindow, Menu, dialog, ipcMain, shell } = require('electron');
const { spawn, execFile } = require('child_process');
const crypto = require('crypto');
const fs = require('fs');
const http = require('http');
const net = require('net');
const os = require('os');
const path = require('path');
const backups = require('./backup.cjs');

const SMOKE = process.argv.includes('--smoke-test');
const A7 = { width: 74000, height: 105000 }; // microns, what the printer driver gets

// ---------- where everything lives ----------
const stageDir = path.join(__dirname, 'stage');
const RES = app.isPackaged ? process.resourcesPath : stageDir;
const useStage = app.isPackaged || fs.existsSync(path.join(stageDir, 'app', 'artisan'));
const APP_DIR = useStage ? path.join(RES, 'app') : path.resolve(__dirname, '..');
const PHP_DIR = useStage ? path.join(RES, 'php') : null;
const PHP_EXE = PHP_DIR ? path.join(PHP_DIR, 'php.exe') : 'php';

if (SMOKE) app.setPath('userData', path.join(os.tmpdir(), `opac-smoke-${process.pid}`));
const DATA = app.getPath('userData');
const P = {
  db: path.join(DATA, 'database', 'opac.sqlite'),
  storage: path.join(DATA, 'storage'),
  cache: path.join(DATA, 'cache'),
  config: path.join(DATA, 'config.json'),
  log: path.join(DATA, 'storage', 'logs', 'desktop.log'),
};

let config = null;
let server = null;
let port = 0;
let mainWin = null;
let splash = null;
let quitting = false;
let restarting = false;
let backupTimer = null;

function log(...parts) {
  const line = `[${new Date().toISOString()}] ${parts.join(' ')}\n`;
  try { fs.appendFileSync(P.log, line); } catch { /* folder may not exist yet */ }
  if (!app.isPackaged || SMOKE) process.stdout.write(line);
}

// ---------- settings for this computer ----------
const DEFAULT_CONFIG = {
  port: 8123, lan: false, printer: '', silent: false, autoPrint: true, copies: 1,
  backupFolder: '', autoBackup: true, keepBackups: 30, lastBackupAt: 0, lastBackupFile: '', lastBackupError: '',
};

function loadConfig() {
  let saved = {};
  try { saved = JSON.parse(fs.readFileSync(P.config, 'utf8')); } catch { /* first run */ }
  config = { ...DEFAULT_CONFIG, ...saved };
  if (!config.appKey) {
    config.appKey = `base64:${crypto.randomBytes(32).toString('base64')}`;
    saveConfig();
  }
  // google drive for desktop installed: back up there unless the librarian chose another folder
  if (!config.backupFolder && !SMOKE) {
    const drive = backups.googleFolder();
    if (drive) { config.backupFolder = drive; saveConfig(); }
  }
}

function saveConfig() {
  fs.writeFileSync(P.config, JSON.stringify(config, null, 2));
}

function publicConfig() {
  const { appKey, ...rest } = config;
  return rest;
}

// ---------- php ----------
function ensureFolders() {
  for (const dir of [
    path.dirname(P.db), P.cache,
    path.join(P.storage, 'app', 'public'),
    path.join(P.storage, 'framework', 'cache', 'data'),
    path.join(P.storage, 'framework', 'sessions'),
    path.join(P.storage, 'framework', 'views'),
    path.join(P.storage, 'logs'),
  ]) fs.mkdirSync(dir, { recursive: true });
  if (!fs.existsSync(P.db)) fs.writeFileSync(P.db, '');
}

function phpArgs(extra) {
  if (!PHP_DIR) return extra; // dev: the php on PATH with its own php.ini
  const ext = path.join(PHP_DIR, 'ext');
  const ca = path.join(PHP_DIR, 'cacert.pem');
  return [
    '-c', path.join(PHP_DIR, 'php.ini'),
    '-d', `extension_dir=${ext}`,
    '-d', `curl.cainfo=${ca}`,
    '-d', `openssl.cafile=${ca}`,
    ...extra,
  ];
}

function phpEnv() {
  const base = `http://127.0.0.1:${port || config.port}`;
  return {
    ...process.env,
    APP_NAME: 'USTP Library OPAC',
    APP_ENV: 'production',
    APP_DEBUG: 'false',
    APP_KEY: config.appKey,
    APP_URL: base,
    DB_CONNECTION: 'sqlite',
    DB_DATABASE: P.db,
    OPAC_STORAGE_PATH: P.storage,
    APP_SERVICES_CACHE: path.join(P.cache, 'services.php'),
    APP_PACKAGES_CACHE: path.join(P.cache, 'packages.php'),
    APP_CONFIG_CACHE: path.join(P.cache, 'config.php'),
    APP_ROUTES_CACHE: path.join(P.cache, 'routes-v7.php'),
    APP_EVENTS_CACHE: path.join(P.cache, 'events.php'),
    LOG_CHANNEL: 'single',
    LOG_LEVEL: 'warning',
    SESSION_DRIVER: 'file',
    CACHE_DRIVER: 'file',
    QUEUE_CONNECTION: 'sync',
    OPAC_DESKTOP: '1',
  };
}

function runPhp(args) {
  return new Promise((resolve, reject) => {
    execFile(PHP_EXE, phpArgs(args), { cwd: APP_DIR, env: phpEnv(), windowsHide: true, timeout: 180000 }, (err, stdout, stderr) => {
      if (stdout) log('php:', stdout.trim());
      if (stderr) log('php err:', stderr.trim());
      if (err) reject(new Error((stderr || stdout || err.message).trim()));
      else resolve(stdout);
    });
  });
}

function portFree(p, host) {
  return new Promise((resolve) => {
    const s = net.createServer();
    s.once('error', () => resolve(false));
    s.once('listening', () => s.close(() => resolve(true)));
    s.listen(p, host);
  });
}

async function pickPort() {
  const host = config.lan ? '0.0.0.0' : '127.0.0.1';
  for (let p = Number(config.port) || 8123; p < (Number(config.port) || 8123) + 40; p++) {
    if (await portFree(p, host)) return p;
  }
  throw new Error('No free network port was found for the catalog server.');
}

function ping(p) {
  return new Promise((resolve) => {
    const req = http.get({ host: '127.0.0.1', port: p, path: '/api/v1/setup', timeout: 3000 }, (res) => {
      res.resume();
      resolve(res.statusCode === 200);
    });
    req.on('error', () => resolve(false));
    req.on('timeout', () => { req.destroy(); resolve(false); });
  });
}

async function startServer() {
  ensureFolders();
  log('starting, app folder', APP_DIR);
  await runPhp(['artisan', 'migrate', '--force', '--no-interaction']);

  port = await pickPort();
  const host = config.lan ? '0.0.0.0' : '127.0.0.1';
  // a cache of its own: never attach to another php's shared memory (crashes on windows)
  const cacheDir = path.join(P.cache, 'opcache');
  fs.mkdirSync(cacheDir, { recursive: true });
  const ownCache = PHP_DIR ? ['-d', `opcache.cache_id=opac${process.pid}`, '-d', `opcache.file_cache=${cacheDir}`] : [];
  server = spawn(PHP_EXE, phpArgs([...ownCache, '-S', `${host}:${port}`, '-t', 'public', 'server.php']), {
    cwd: APP_DIR, env: phpEnv(), windowsHide: true,
  });
  server.stdout.on('data', () => {}); // php -S logs every request on stderr; keep it quiet
  server.stderr.on('data', (d) => { const t = String(d); if (/error|fatal|warning/i.test(t)) log('server:', t.trim()); });
  server.on('exit', (code) => {
    log('server stopped with code', code);
    server = null;
    if (!quitting && !restarting) {
      dialog.showErrorBox('USTP Library OPAC', `The catalog server stopped unexpectedly (code ${code}).\n\nThe log is in:\n${P.log}`);
      app.quit();
    }
  });

  for (let i = 0; i < 120; i++) {
    if (await ping(port)) { log('server ready on', host, port); return; }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error('The catalog server did not start in time.');
}

// stop the php server and wait until the database file is free
function stopServerAndWait() {
  return new Promise((resolve) => {
    if (!server) { resolve(); return; }
    const s = server;
    s.once('exit', () => resolve());
    try { s.kill(); } catch { resolve(); }
    setTimeout(resolve, 5000);
  });
}

function stopServer() {
  quitting = true;
  if (server) {
    try { server.kill(); } catch { /* already gone */ }
    server = null;
  }
}

const baseUrl = () => `http://127.0.0.1:${port}`;
const isOurs = (url) => { try { return new URL(url).origin === baseUrl(); } catch { return false; } };

// ---------- windows ----------
const ICON = path.join(__dirname, 'build', 'icon.png');
const PRELOAD = path.join(__dirname, 'preload.cjs');

function webPrefs() {
  return { preload: PRELOAD, contextIsolation: true, sandbox: true, nodeIntegration: false, spellcheck: false };
}

function guard(win) {
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (isOurs(url) && new URL(url).pathname.startsWith('/print-slips/')) {
      openSlipWindow(url);
    } else if (/^https?:/i.test(url)) {
      shell.openExternal(url);
    }
    return { action: 'deny' };
  });
  win.webContents.on('will-navigate', (e, url) => {
    if (!isOurs(url)) { e.preventDefault(); if (/^https?:/i.test(url)) shell.openExternal(url); }
  });
}

function createSplash() {
  splash = new BrowserWindow({
    width: 420, height: 300, frame: false, resizable: false, show: false, center: true,
    backgroundColor: '#1D1B52', icon: ICON, skipTaskbar: false,
    webPreferences: { contextIsolation: true, sandbox: true },
  });
  splash.loadFile(path.join(__dirname, 'splash.html'), { query: { logo: pathToFileUrl(path.join(APP_DIR, 'public', 'images', 'ustp-logo.png')) } });
  splash.once('ready-to-show', () => { if (!SMOKE) splash.show(); });
}

function pathToFileUrl(p) {
  return `file:///${p.replace(/\\/g, '/')}`;
}

function createMain() {
  mainWin = new BrowserWindow({
    width: 1366, height: 800, minWidth: 1024, minHeight: 640, show: false,
    title: 'USTP Library OPAC', icon: ICON, backgroundColor: '#1D1B52', autoHideMenuBar: true,
    webPreferences: webPrefs(),
  });
  guard(mainWin);
  mainWin.loadURL(`${baseUrl()}/`);
  mainWin.once('ready-to-show', () => {
    if (splash) { splash.destroy(); splash = null; }
    if (!SMOKE) { mainWin.maximize(); mainWin.show(); }
  });
  // closing the main window closes the whole app (kiosk window too)
  mainWin.on('closed', () => { mainWin = null; stopServer(); app.quit(); });
}

function openSlipWindow(url) {
  const full = url.startsWith('http') ? url : `${baseUrl()}${url}`;
  if (!isOurs(full)) return;
  const win = new BrowserWindow({
    width: 760, height: 900, minWidth: 520, minHeight: 600, title: 'Reference Assistance Slip',
    icon: ICON, backgroundColor: '#E9E8F1', autoHideMenuBar: true, parent: mainWin || undefined,
    webPreferences: webPrefs(),
  });
  guard(win);
  win.loadURL(full);
}

function openKiosk() {
  const win = new BrowserWindow({
    kiosk: true, title: 'USTP Library Catalog', icon: ICON, backgroundColor: '#1D1B52', autoHideMenuBar: true,
    webPreferences: webPrefs(),
  });
  guard(win);
  // ctrl + shift + q leaves the kiosk screen
  win.webContents.on('before-input-event', (e, input) => {
    if (input.type === 'keyDown' && input.control && input.shift && input.key.toLowerCase() === 'q') win.close();
  });
  win.loadURL(`${baseUrl()}/?kiosk=1#/catalog`);
}

// ---------- printing on a7 ----------
function loadHidden(url) {
  return new Promise((resolve, reject) => {
    const win = new BrowserWindow({ show: false, width: 800, height: 1000, webPreferences: { contextIsolation: true, sandbox: true } });
    win.webContents.once('did-finish-load', () => resolve(win));
    win.webContents.once('did-fail-load', (e, code, desc) => { win.destroy(); reject(new Error(desc)); });
    win.loadURL(url);
  });
}

async function printSlip({ url, orientation: wanted }) {
  const full = String(url || '').startsWith('http') ? url : `${baseUrl()}${url}`;
  if (!isOurs(full) || !new URL(full).pathname.startsWith('/print-slips/')) {
    return { ok: false, message: 'That is not a slip from this catalog.' };
  }
  let win;
  try {
    win = await loadHidden(full.split('#')[0]);
    // the slip window may have flipped the direction before pressing print
    const orientation = ['portrait', 'landscape'].includes(wanted) ? wanted : await win.webContents.executeJavaScript('document.body.dataset.orientation');
    const landscape = orientation === 'landscape';
    await win.webContents.executeJavaScript(`window.opacSetOrientation && window.opacSetOrientation('${landscape ? 'landscape' : 'portrait'}')`);
    const options = {
      silent: Boolean(config.silent),
      printBackground: true,
      deviceName: config.printer || undefined,
      margins: { marginType: 'none' },
      pageSize: A7,
      landscape,
      copies: Math.max(1, Math.min(5, Number(config.copies) || 1)),
    };
    const result = await new Promise((resolve) => {
      win.webContents.print(options, (success, reason) => resolve({ success, reason }));
    });
    log('print', full, JSON.stringify({ ...options, result }));
    if (result.success) return { ok: true, message: config.silent ? 'Sent to the printer.' : 'Printed.' };
    if (/cancel/i.test(result.reason || '')) return { ok: false, message: 'Printing was cancelled.' };
    return { ok: false, message: `The printer did not take the slip (${result.reason || 'unknown reason'}). Check the printer in Settings.` };
  } catch (err) {
    return { ok: false, message: err.message };
  } finally {
    if (win && !win.isDestroyed()) win.destroy();
  }
}

// ---------- backup and restore ----------
async function backupNow({ manual = false } = {}) {
  let folder = config.backupFolder;
  if (!folder && manual) {
    const res = await dialog.showOpenDialog(mainWin, { title: 'Choose where to keep backups', properties: ['openDirectory', 'createDirectory'] });
    if (res.canceled || !res.filePaths[0]) return { ok: false };
    folder = config.backupFolder = res.filePaths[0];
  }
  if (!folder) return { ok: false, message: 'Choose a backup folder first.' };
  try {
    const file = await backups.backupTo(runPhp, P.db, folder);
    backups.pruneOld(folder, Number(config.keepBackups) || 30);
    Object.assign(config, { lastBackupAt: Date.now(), lastBackupFile: file, lastBackupError: '' });
    saveConfig();
    log('backup saved', file);
    return { ok: true, path: file };
  } catch (err) {
    const message = fs.existsSync(folder)
      ? `Backup failed: ${err.message}`
      : `The backup folder is not available (${folder}). If it is Google Drive, open Google Drive for desktop and sign in.`;
    Object.assign(config, { lastBackupError: message });
    saveConfig();
    log('backup failed', message);
    return { ok: false, message };
  }
}

// once a day, checked every few hours while the app is open
function startAutoBackup() {
  const tick = () => {
    if (!config.autoBackup || !config.backupFolder) return;
    if (Date.now() - (Number(config.lastBackupAt) || 0) < 20 * 3600 * 1000) return;
    backupNow().catch(() => {});
  };
  setTimeout(tick, 60 * 1000);
  backupTimer = setInterval(tick, 3 * 3600 * 1000);
}

function backupStatus() {
  const drive = backups.findGoogleDrive();
  const folder = config.backupFolder || '';
  return {
    folder,
    folderExists: Boolean(folder && fs.existsSync(folder)),
    inGoogleDrive: backups.isInGoogleDrive(folder),
    googleDrive: drive,
    googleFolder: drive ? backups.googleFolder() : null,
    autoBackup: config.autoBackup !== false,
    keep: Number(config.keepBackups) || 30,
    lastBackupAt: config.lastBackupAt || 0,
    lastBackupFile: config.lastBackupFile || '',
    lastBackupError: config.lastBackupError || '',
    count: folder ? backups.listBackups(folder).length : 0,
  };
}

// swap the live database for a backup file, keeping a copy of the current data first
async function restoreFrom(file, { ask = true, win = mainWin } = {}) {
  let info;
  try { info = await backups.inspect(runPhp, file); } catch { return { ok: false, message: 'That file is not an OPAC library backup.' }; }
  if (!info.ok) return { ok: false, message: info.message };

  const safetyDir = path.join(DATA, 'backups');
  if (ask) {
    const { response } = await dialog.showMessageBox(win, {
      type: 'warning', buttons: ['Restore this backup', 'Cancel'], defaultId: 1, cancelId: 1,
      title: 'Restore a backup',
      message: 'Replace everything in the catalog with this backup?',
      detail: `${path.basename(file)}\nSaved ${new Date(info.modified).toLocaleString()}\n${info.books} books, ${info.users} accounts, ${info.slips} slips\n\nA copy of the data you have now is kept first, in:\n${safetyDir}`,
    });
    if (response !== 0) return { ok: false };
  }

  let safety;
  try { safety = await backups.backupTo(runPhp, P.db, safetyDir, 'before-restore'); } catch (err) {
    return { ok: false, message: `Could not keep a copy of the current data, so nothing was changed. (${err.message})` };
  }

  restarting = true;
  try {
    await stopServerAndWait();
    backups.swapIn(file, P.db);
    await startServer(); // also upgrades an older backup to this version
  } catch (err) {
    log('restore failed, putting the old data back', err.message);
    await stopServerAndWait();
    backups.swapIn(safety, P.db);
    await startServer();
    restarting = false;
    return { ok: false, message: `That backup could not be opened, so the old data was put back. (${err.message})` };
  }
  restarting = false;
  log('restored', file);
  for (const w of BrowserWindow.getAllWindows()) {
    if (w !== mainWin && w !== win && !w.isDestroyed()) w.close();
  }
  // a new address forces a real reload, so the screens read the restored data
  if (mainWin && !mainWin.isDestroyed()) setTimeout(() => mainWin.loadURL(`${baseUrl()}/?restored=${Date.now()}`), 300);
  return { ok: true, books: info.books, safety };
}

async function chooseAndRestore(e) {
  const win = BrowserWindow.fromWebContents(e.sender) || mainWin;
  const res = await dialog.showOpenDialog(win, {
    title: 'Choose a backup to restore',
    defaultPath: config.backupFolder && fs.existsSync(config.backupFolder) ? config.backupFolder : app.getPath('documents'),
    properties: ['openFile'],
    filters: [{ name: 'OPAC backup', extensions: ['sqlite', 'sqlite3', 'db'] }],
  });
  if (res.canceled || !res.filePaths[0]) return { ok: false };
  return restoreFrom(res.filePaths[0], { win });
}

function lanUrls() {
  const urls = [];
  for (const list of Object.values(os.networkInterfaces())) {
    for (const a of list || []) {
      if (a.family === 'IPv4' && !a.internal && !a.address.startsWith('169.254.')) urls.push(`http://${a.address}:${port}`);
    }
  }
  return urls;
}

// ---------- bridge for the screens (see preload.cjs) ----------
function registerIpc() {
  ipcMain.handle('opac:getConfig', () => publicConfig());
  ipcMain.on('opac:autoPrint', (e) => { e.returnValue = config.autoPrint !== false; });
  ipcMain.on('opac:version', (e) => { e.returnValue = app.getVersion(); });
  ipcMain.handle('opac:setConfig', async (e, patch = {}) => {
    const allowed = ['printer', 'silent', 'autoPrint', 'copies', 'lan', 'port'];
    const before = { lan: config.lan, port: config.port };
    for (const k of allowed) if (k in patch) config[k] = patch[k];
    saveConfig();
    const restartNeeded = before.lan !== config.lan || before.port !== config.port;
    if (restartNeeded) {
      const { response } = await dialog.showMessageBox(BrowserWindow.fromWebContents(e.sender), {
        type: 'question', buttons: ['Restart now', 'Later'], defaultId: 0, cancelId: 1,
        title: 'Restart needed', message: 'The network change takes effect after the app restarts.',
      });
      if (response === 0) { app.relaunch(); app.quit(); }
    }
    return { ...publicConfig(), restartNeeded };
  });
  ipcMain.handle('opac:getPrinters', async (e) => {
    const list = await e.sender.getPrintersAsync();
    return list.map((p) => ({ name: p.name, displayName: p.displayName, isDefault: Boolean(p.isDefault) }));
  });
  ipcMain.handle('opac:lanUrls', () => (config.lan ? lanUrls() : []));
  ipcMain.handle('opac:printSlip', (e, opts) => printSlip(opts || {}));
  ipcMain.handle('opac:openSlip', (e, opts) => { openSlipWindow((opts || {}).url); });
  ipcMain.handle('opac:openKiosk', () => openKiosk());
  ipcMain.handle('opac:openDataFolder', () => shell.openPath(DATA));
  ipcMain.handle('opac:backup', () => backupNow({ manual: true }));
  ipcMain.handle('opac:backupStatus', () => backupStatus());
  ipcMain.handle('opac:backupNow', () => backupNow({ manual: true }));
  ipcMain.handle('opac:setAutoBackup', (e, on) => { config.autoBackup = Boolean(on); saveConfig(); return backupStatus(); });
  ipcMain.handle('opac:useGoogleDrive', () => {
    const folder = backups.googleFolder();
    if (folder) { fs.mkdirSync(folder, { recursive: true }); config.backupFolder = folder; config.lastBackupError = ''; saveConfig(); }
    return backupStatus();
  });
  ipcMain.handle('opac:chooseBackupFolder', async (e) => {
    const res = await dialog.showOpenDialog(BrowserWindow.fromWebContents(e.sender), {
      title: 'Choose where to keep backups', properties: ['openDirectory', 'createDirectory'],
      defaultPath: config.backupFolder || backups.findGoogleDrive() || app.getPath('documents'),
    });
    if (!res.canceled && res.filePaths[0]) { config.backupFolder = res.filePaths[0]; config.lastBackupError = ''; saveConfig(); }
    return backupStatus();
  });
  ipcMain.handle('opac:openBackupFolder', () => (config.backupFolder ? shell.openPath(config.backupFolder) : null));
  ipcMain.handle('opac:restore', (e) => chooseAndRestore(e));
  // open the app when windows starts (only the installed app can do this)
  ipcMain.handle('opac:getStartup', () => ({ supported: app.isPackaged, enabled: app.isPackaged && app.getLoginItemSettings().openAtLogin }));
  ipcMain.handle('opac:setStartup', (e, on) => {
    if (!app.isPackaged) return { supported: false, enabled: false };
    app.setLoginItemSettings({ openAtLogin: Boolean(on) });
    return { supported: true, enabled: app.getLoginItemSettings().openAtLogin };
  });
}

function buildMenu() {
  Menu.setApplicationMenu(Menu.buildFromTemplate([
    {
      label: 'View',
      submenu: [
        { role: 'reload' }, { role: 'forceReload' }, { type: 'separator' },
        { role: 'resetZoom' }, { role: 'zoomIn' }, { role: 'zoomOut' }, { type: 'separator' },
        { role: 'togglefullscreen' }, { role: 'toggleDevTools' },
      ],
    },
    {
      label: 'Help',
      submenu: [
        { label: 'Open data folder', click: () => shell.openPath(DATA) },
        { label: 'Open log file', click: () => shell.openPath(P.log) },
      ],
    },
  ]));
}

// ---------- smoke test: boot, render, print a7 to pdf, quit ----------
async function smokeTest() {
  const out = process.env.OPAC_SMOKE_OUT || DATA;
  const report = { ok: false, port };
  try {
    const win = new BrowserWindow({ show: false, width: 1366, height: 800, webPreferences: webPrefs() });
    await win.loadURL(`${baseUrl()}/`);
    await new Promise((r) => setTimeout(r, 2500));
    report.rendered = await win.webContents.executeJavaScript("document.querySelector('#app').children.length > 0 && document.body.innerText.slice(0, 120)");
    report.bridge = await win.webContents.executeJavaScript('typeof window.opacDesktop === "object" && typeof window.opacDesktop.printSlip === "function"');
    fs.writeFileSync(path.join(out, 'smoke-first-run.png'), (await win.webContents.capturePage()).toPNG());

    // make a librarian, a book and a slip through the api
    const api = async (method, p, body, token) => {
      const res = await fetch(`${baseUrl()}/api/v1${p}`, {
        method, headers: { Accept: 'application/json', 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
        body: body ? JSON.stringify(body) : undefined,
      });
      return res.json();
    };
    const setup = await api('POST', '/setup', { name: 'Smoke Test', email: 'smoke@test.local', password: 'smoketest1', password_confirmation: 'smoketest1', campus_name: 'Smoke Campus' });
    const book = await api('POST', '/books', { title: 'Smoke Test Book', format: 'Print', copy_count: 2, call_number: 'QA76 .S6', shelf_location: 'Shelf S-1', author_names: ['Tester'] }, setup.token);
    const slip = await api('POST', `/books/${book.book_id}/print-slip`, { requester_name: 'Kiosk Guest', course: 'BSIT' });
    report.slip = slip.transaction && slip.transaction.slip_number;

    for (const dir of ['portrait', 'landscape']) {
      const sw = await loadHidden(`${baseUrl()}${slip.print_url}`);
      if (dir === 'landscape') await sw.webContents.executeJavaScript("window.opacSetOrientation('landscape')");
      const pdf = await sw.webContents.printToPDF({
        printBackground: true, preferCSSPageSize: true, landscape: dir === 'landscape',
        pageSize: { width: 74 / 25.4, height: 105 / 25.4 }, margins: { top: 0, bottom: 0, left: 0, right: 0 },
      });
      fs.writeFileSync(path.join(out, `smoke-slip-${dir}.pdf`), pdf);
      sw.destroy();
    }
    report.printers = (await win.webContents.getPrintersAsync()).length;
    // backup -> add a book -> restore -> the extra book is gone again
    const folder = path.join(out, 'backups');
    config.backupFolder = folder;
    const saved = await backupNow();
    await api('POST', '/books', { title: 'Added after the backup', format: 'Print', copy_count: 1 }, setup.token);
    const before = (await api('GET', '/books')).total;
    report.beforeRestore = { port, setup: (await api('GET', '/setup')).needs_setup };
    const restored = saved.ok ? await restoreFrom(saved.path, { ask: false, win }) : { ok: false };
    const after = (await api('GET', '/books')).total;
    report.afterRestore = { port, setup: (await api('GET', '/setup')).needs_setup, me: (await api('GET', '/auth/me', null, setup.token)).role || 'no session' };
    report.backup = { saved: saved.ok, file: saved.path && path.basename(saved.path), booksBeforeRestore: before, booksAfterRestore: after, restored: restored.ok };
    const bad = path.join(out, 'not-a-backup.sqlite');
    fs.writeFileSync(bad, 'hello');
    report.backup.rejectsJunk = (await restoreFrom(bad, { ask: false, win })).ok === false;
    report.backup.serverStillUp = await ping(port);
    report.googleDrive = backups.findGoogleDrive();

    // the librarian settings page with the desktop-only cards
    await win.webContents.executeJavaScript(`sessionStorage.setItem('opac_token', ${JSON.stringify(setup.token)})`);
    await win.loadURL(`${baseUrl()}/?check=settings#/admin/settings`);
    await new Promise((r) => setTimeout(r, 3500));
    report.settingsCards = await win.webContents.executeJavaScript(
      "(() => { const t = document.body.innerText; const el = [...document.querySelectorAll('h3')].find((h) => h.textContent.includes('Backups')); if (el) el.scrollIntoView(); return t.includes('Backups & restore') && t.includes('Open OPAC when this computer starts') && t.includes('Google Drive'); })()"
    );
    await new Promise((r) => setTimeout(r, 600));
    await win.webContents.executeJavaScript("(() => { const h = [...document.querySelectorAll('h3')].find((x) => x.textContent.includes('Share with other')); const m = document.querySelector('.main-body'); if (h && m) m.scrollTop = h.getBoundingClientRect().top + m.scrollTop - 90; })()");
    await new Promise((r) => setTimeout(r, 500));
    fs.writeFileSync(path.join(out, 'smoke-settings.png'), (await win.webContents.capturePage()).toPNG());
    report.ok = Boolean(report.rendered && report.bridge && report.slip && saved.ok && restored.ok && after === before - 1 && report.backup.rejectsJunk && report.backup.serverStillUp && report.settingsCards);
  } catch (err) {
    report.error = err.stack || err.message;
  }
  fs.writeFileSync(path.join(out, 'smoke-report.json'), JSON.stringify(report, null, 2));
  log('smoke', JSON.stringify(report));
  stopServer();
  app.exit(report.ok ? 0 : 1);
}

// ---------- start ----------
if (!SMOKE && !app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (mainWin) { if (mainWin.isMinimized()) mainWin.restore(); mainWin.focus(); }
  });

  app.whenReady().then(async () => {
    fs.mkdirSync(path.join(P.storage, 'logs'), { recursive: true });
    loadConfig();
    registerIpc();
    buildMenu();
    createSplash();
    try {
      await startServer();
    } catch (err) {
      log('start failed', err.stack || err.message);
      if (splash) splash.destroy();
      if (SMOKE) { fs.writeFileSync(path.join(process.env.OPAC_SMOKE_OUT || DATA, 'smoke-report.json'), JSON.stringify({ ok: false, error: err.message })); app.exit(1); return; }
      dialog.showErrorBox('USTP Library OPAC could not start', `${err.message}\n\nThe log is in:\n${P.log}`);
      app.quit();
      return;
    }
    if (SMOKE) { if (splash) splash.destroy(); await smokeTest(); return; }
    createMain();
    startAutoBackup();
  });

  app.on('window-all-closed', () => { if (SMOKE) return; stopServer(); app.quit(); });
  app.on('before-quit', stopServer);
}
