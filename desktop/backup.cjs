// backups for the library database.
// the easy cloud: "google drive for desktop" shows google drive as a normal
// folder (usually G:\My Drive). we save a copy there every day and google
// uploads it by itself, even later if the internet was down.
const fs = require('fs');
const os = require('os');
const path = require('path');

const NAME = /^opac-backup-\d{4}-\d{2}-\d{2}_\d{4}\.sqlite$/;
const FOLDER_NAME = 'USTP Library OPAC backups';

// google drive for desktop: a drive letter with "My Drive", or the older synced folders
function findGoogleDrive() {
  const places = [];
  for (const letter of 'GHIJKLMNOPQRSTUVWXYZDEF') places.push(`${letter}:\\My Drive`);
  const home = os.homedir();
  places.push(path.join(home, 'My Drive'), path.join(home, 'Google Drive', 'My Drive'), path.join(home, 'Google Drive'));
  for (const p of places) {
    try { if (fs.statSync(p).isDirectory()) return p; } catch { /* not there */ }
  }
  return null;
}

function googleFolder() {
  const drive = findGoogleDrive();
  return drive ? path.join(drive, FOLDER_NAME) : null;
}

function isInGoogleDrive(folder) {
  const drive = findGoogleDrive();
  return Boolean(drive && folder && path.resolve(folder).toLowerCase().startsWith(path.resolve(drive).toLowerCase()));
}

function stamp(d = new Date()) {
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}_${p(d.getHours())}${p(d.getMinutes())}`;
}

// a clean copy of the database, safe even while the catalog is being used
async function backupTo(runPhp, dbPath, folder, prefix = 'opac-backup') {
  fs.mkdirSync(folder, { recursive: true });
  let dest = path.join(folder, `${prefix}-${stamp()}.sqlite`);
  for (let i = 2; fs.existsSync(dest); i++) dest = path.join(folder, `${prefix}-${stamp()}-${i}.sqlite`);
  await runPhp(['-r', 'list(, $src, $dst) = $argv; $db = new PDO("sqlite:" . $src); $db->exec("VACUUM INTO " . $db->quote($dst));', dbPath, dest]);
  if (!fs.existsSync(dest) || fs.statSync(dest).size === 0) throw new Error('The backup file was not written.');
  return dest;
}

// keep the newest few daily backups, never touch other files in the folder
function pruneOld(folder, keep) {
  let files = [];
  try { files = fs.readdirSync(folder).filter((f) => NAME.test(f)).sort().reverse(); } catch { return 0; }
  let removed = 0;
  for (const f of files.slice(Math.max(1, keep))) {
    try { fs.unlinkSync(path.join(folder, f)); removed++; } catch { /* in use or synced, try next time */ }
  }
  return removed;
}

// open a backup read-only and check it really is an opac database
async function inspect(runPhp, file) {
  const code = [
    'list(, $f) = $argv;',
    'try {',
    '  $db = new PDO("sqlite:" . $f, null, null, [PDO::SQLITE_ATTR_OPEN_FLAGS => PDO::SQLITE_OPEN_READONLY, PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION]);',
    '  $check = $db->query("PRAGMA quick_check")->fetchColumn();',
    '  $tables = $db->query("select name from sqlite_master where type = \'table\'")->fetchAll(PDO::FETCH_COLUMN);',
    '  $need = ["books", "users", "migrations"];',
    '  if (array_diff($need, $tables)) { echo json_encode(["ok" => false, "message" => "That file is not an OPAC library backup."]); exit; }',
    '  $count = function ($t) use ($db, $tables) { return in_array($t, $tables) ? (int) $db->query("select count(*) from $t")->fetchColumn() : 0; };',
    '  echo json_encode(["ok" => $check === "ok", "message" => $check === "ok" ? "" : "That backup file is damaged.", "books" => $count("books"), "users" => $count("users"), "slips" => $count("print_transactions")]);',
    '} catch (Throwable $e) { echo json_encode(["ok" => false, "message" => "That file is not an OPAC library backup."]); }',
  ].join(' ');
  const out = await runPhp(['-r', code, file]);
  const info = JSON.parse(String(out).trim().split('\n').pop());
  info.modified = fs.statSync(file).mtime.toISOString();
  return info;
}

// put a backup in place of the live database (the server must be stopped)
function swapIn(file, dbPath) {
  for (const extra of ['-journal', '-wal', '-shm']) {
    try { fs.unlinkSync(dbPath + extra); } catch { /* not there */ }
  }
  fs.copyFileSync(file, dbPath);
}

function listBackups(folder) {
  try {
    return fs.readdirSync(folder).filter((f) => NAME.test(f)).sort().reverse()
      .map((f) => ({ name: f, size: fs.statSync(path.join(folder, f)).size }));
  } catch { return []; }
}

module.exports = { findGoogleDrive, googleFolder, isInGoogleDrive, backupTo, pruneOld, inspect, swapIn, listBackups, FOLDER_NAME };
