# USTP Library OPAC

Online Public Access Catalog for the USTP library. Students search the catalog, see the shelf
and free copies, and print the official **Reference Assistance Slip (FM-USTP-LIB-02) on A7 paper**.
The librarian manages books, copies, slips, accounts and the slip header.

It ships as a **Windows app** with its own PHP and a SQLite database, so the library PC needs
no XAMPP, MySQL or Docker.

## Install it in the library

1. Copy `USTP-Library-OPAC-Setup-2.1.0.exe` to the library PC and run it.
   Windows may say *"Windows protected your PC"* because the installer is not code-signed:
   click **More info**, then **Run anyway**.
2. Open **USTP Library OPAC** from the desktop. The first time, it asks you to create the
   librarian account and type the campus name.
3. In **Settings**:
   - choose the slip printer and load **A7 paper (74 × 105 mm)**,
   - pick portrait or landscape,
   - turn on **Print straight to the printer** if you don't want a print dialog every time.
4. Optional: tick **Share with other library PCs**. Student/kiosk PCs on the same network open
   the address shown there in any browser. Windows asks once to allow it through the firewall:
   choose *Private networks*.
5. Optional: **Open kiosk window** (sidebar) turns this PC into a full-screen student catalog.
   Press **Ctrl + Shift + Q** to leave it.

Data lives in `%APPDATA%\USTP Library OPAC` (database, logs). Uninstalling keeps the data.

### Backups to Google Drive, restore, start with Windows

- Install **Google Drive for desktop** (free) on the library PC and sign in with the library's Google
  account. OPAC finds it (the `G:\My Drive` folder) and saves a backup there **once a day** while it is
  open; Google uploads it by itself. The newest 30 are kept. Any other folder works too
  (**Settings → Backups & restore → Change…**).
- **Restore from a backup…** checks the file, keeps a copy of the current data in
  `%APPDATA%\USTP Library OPAC\backups`, swaps the backup in and reloads. Use it to move the catalog
  from one computer to another.
- **Settings → Startup → Open OPAC when this computer starts** so kiosks always find it running.

## Who can do what

| | Guest / kiosk | Student | Librarian |
|---|---|---|---|
| Search the catalog, see shelf and copies | yes | yes | yes |
| Print a slip | yes (name + course asked), can be turned off | yes, uses their profile | yes, for walk-ins |
| Rate books (1–5 stars + short review), ♥ favorites | | yes | removes reviews |
| My history (slips), profile, password | | yes | |
| Books, copies, returns, authors, accounts, slip history, CSV export, settings | | | yes |

Logins use tokens (Laravel Sanctum). The slip page only opens from a signed link.

## Adding books fast (ISBN)

Scan the barcode in **Books & copies → Add a book**. As soon as a valid ISBN is in the box the app asks
Open Library and Google Books at the same time and fills in title, authors, publisher, year, subjects,
cover and a suggested call number (Library of Congress or Dewey). Authors already in the catalog are
linked, new ones are added on save. Scanning a book that is already in the catalog offers **Add 1 copy**.
**Save & add next** keeps the form open for the next book. Answers are remembered for 30 days.

Google Books limits lookups per internet connection. A free API key in **Settings → ISBN lookup** fixes that
(console.cloud.google.com → enable "Books API" → Credentials → API key).

## The slip

`resources/views/print-slip.blade.php`. A7 portrait is 74 × 105 mm, landscape 105 × 74 mm.
The desktop app sends that exact paper size to the printer driver (`desktop/main.cjs`, `printSlip`).
In a normal browser the page sets `@page { size: 74mm 105mm }`, so pick A7 in the print dialog.
The header text (document code, revision, effective date, campus) is editable in Settings.
The logo is `public/images/ustp-logo.png`.

## Develop

Needs PHP 8.2 (with `pdo_sqlite`), Composer and Node 20+.

```bash
composer install
npm install
npm run build          # or: npm run dev
```

Run against SQLite without touching `.env` (Git Bash):

```bash
export DB_CONNECTION=sqlite DB_DATABASE="$PWD/database/opac.sqlite" APP_KEY=base64:$(php -r 'echo base64_encode(random_bytes(32));')
touch database/opac.sqlite
php -d extension=pdo_sqlite artisan migrate
php -d extension=pdo_sqlite -S 127.0.0.1:8123 -t public server.php
```

The Docker setup (`docker compose up`) still works with MySQL.

## Build the Windows installer

```bash
composer install --no-dev --optimize-autoloader
cd desktop
npm install
npm run dist           # stages app + php, then builds dist/USTP-Library-OPAC-Setup-<version>.exe
npm run smoke          # optional: boots hidden, prints test A7 PDFs, backs up + restores, checks Settings
```
