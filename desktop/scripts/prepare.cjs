// gathers everything the installer needs into desktop/stage:
//   stage/app  the laravel app (code, vendor, built screens), no .env, no data
//   stage/php  a small php runtime with only the extensions the app uses
// run: node scripts/prepare.cjs   (npm run dist does it for you)
const { execFileSync, execSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..', '..');
const DESK = path.resolve(__dirname, '..');
const STAGE = path.join(DESK, 'stage');
const APP = path.join(STAGE, 'app');
const PHP = path.join(STAGE, 'php');

function step(msg) { console.log(`\n> ${msg}`); }

function copy(from, to, filter) {
  fs.cpSync(from, to, {
    recursive: true,
    filter: (src) => {
      const rel = path.relative(from, src).replace(/\\/g, '/');
      return !filter || filter(rel, src);
    },
  });
}

function findPhpDir() {
  if (process.env.PHP_DIR) return process.env.PHP_DIR;
  const out = execSync('where php', { encoding: 'utf8' }).split(/\r?\n/).find(Boolean);
  if (!out) throw new Error('php.exe not found. Install PHP 8.2 or set PHP_DIR.');
  return path.dirname(out.trim());
}

step('cleaning stage');
fs.rmSync(STAGE, { recursive: true, force: true });
fs.mkdirSync(APP, { recursive: true });
fs.mkdirSync(path.join(PHP, 'ext'), { recursive: true });

step('building the screens (npm run build)');
execSync('npm run build', { cwd: ROOT, stdio: 'inherit' });

step('checking vendor has no dev packages');
const installed = JSON.parse(fs.readFileSync(path.join(ROOT, 'vendor', 'composer', 'installed.json'), 'utf8'));
if (installed.dev !== false) {
  console.warn('  vendor includes dev packages. For a smaller app run: composer install --no-dev --optimize-autoloader');
}

step('copying the laravel app');
for (const dir of ['app', 'config', 'routes', 'vendor']) copy(path.join(ROOT, dir), path.join(APP, dir));
copy(path.join(ROOT, 'bootstrap'), path.join(APP, 'bootstrap'), (rel) => !rel.startsWith('cache/') || rel === 'cache/.gitignore');
fs.mkdirSync(path.join(APP, 'bootstrap', 'cache'), { recursive: true });
copy(path.join(ROOT, 'database', 'migrations'), path.join(APP, 'database', 'migrations'));
copy(path.join(ROOT, 'resources', 'views'), path.join(APP, 'resources', 'views'));
if (fs.existsSync(path.join(ROOT, 'resources', 'lang'))) copy(path.join(ROOT, 'resources', 'lang'), path.join(APP, 'resources', 'lang'));
copy(path.join(ROOT, 'public'), path.join(APP, 'public'), (rel) => rel !== 'hot' && !rel.startsWith('storage'));
for (const file of ['artisan', 'server.php', 'composer.json']) fs.copyFileSync(path.join(ROOT, file), path.join(APP, file));
// the app runs from env values main.cjs passes, never from a .env file
for (const junk of ['.env', 'public/hot']) fs.rmSync(path.join(APP, junk), { force: true });

step('copying a small php runtime');
const phpDir = findPhpDir();
console.log('  from', phpDir);
const rootFiles = ['php.exe', 'php8ts.dll', 'libssl-3-x64.dll', 'libcrypto-3-x64.dll', 'libssh2.dll', 'nghttp2.dll', 'brotlidec.dll', 'brotlicommon.dll', 'libsqlite3.dll', 'license.txt'];
for (const f of rootFiles) fs.copyFileSync(path.join(phpDir, f), path.join(PHP, f));
for (const e of ['curl', 'fileinfo', 'mbstring', 'openssl', 'pdo_sqlite', 'sqlite3', 'opcache']) {
  fs.copyFileSync(path.join(phpDir, 'ext', `php_${e}.dll`), path.join(PHP, 'ext', `php_${e}.dll`));
}
// visual c++ runtime next to php.exe, so pcs without the redistributable still work
const sys32 = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32');
for (const f of ['vcruntime140.dll', 'vcruntime140_1.dll']) {
  if (fs.existsSync(path.join(sys32, f))) fs.copyFileSync(path.join(sys32, f), path.join(PHP, f));
}
fs.copyFileSync(path.join(DESK, 'php', 'php.ini'), path.join(PHP, 'php.ini'));
fs.copyFileSync(path.join(DESK, 'php', 'cacert.pem'), path.join(PHP, 'cacert.pem'));

step('checking the staged php');
const ver = execFileSync(path.join(PHP, 'php.exe'), ['-c', path.join(PHP, 'php.ini'), '-d', `extension_dir=${path.join(PHP, 'ext')}`, '-r', 'echo PHP_VERSION, " ", implode(",", array_filter(["pdo_sqlite","sqlite3","mbstring","openssl","curl","fileinfo"], "extension_loaded")), " opcache=", (int) function_exists("opcache_get_status");'], { encoding: 'utf8' });
console.log(' ', ver);
if (!/pdo_sqlite.*openssl.*curl/.test(ver)) throw new Error('staged php is missing extensions');

function size(dir) {
  let total = 0;
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    total += e.isDirectory() ? size(p) : fs.statSync(p).size;
  }
  return total;
}
console.log(`\nstage ready: app ${(size(APP) / 1048576).toFixed(1)} MB, php ${(size(PHP) / 1048576).toFixed(1)} MB`);
