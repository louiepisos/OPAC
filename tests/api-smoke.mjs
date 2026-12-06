// end-to-end check of the api. run it against a server with an EMPTY database:
//   node tests/api-smoke.mjs http://127.0.0.1:8123
// it creates the librarian, books, a student and slips, then checks permissions,
// a7 slip links, returns, stats, csv export and settings.
const BASE = process.argv[2] || 'http://127.0.0.1:8123';
let pass = 0, fail = 0;
const ok = (cond, label, extra = '') => { if (cond) { pass++; console.log('  ok   ', label); } else { fail++; console.log('  FAIL ', label, extra); } };

async function call(method, path, body, token) {
  const headers = { Accept: 'application/json' };
  if (body) headers['Content-Type'] = 'application/json';
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(BASE + path, { method, headers, body: body ? JSON.stringify(body) : undefined });
  const text = await res.text();
  let data; try { data = JSON.parse(text); } catch { data = text; }
  return { status: res.status, data, headers: res.headers };
}
const api = (m, p, b, t) => call(m, '/api/v1' + p, b, t);

console.log('setup');
let r = await api('GET', '/setup');
ok(r.status === 200 && r.data.needs_setup === true, 'fresh install asks for setup', JSON.stringify(r.data));
r = await api('GET', '/stats');
ok(r.status === 401, 'admin data needs sign in', r.status);
r = await api('POST', '/setup', { name: 'Maria Santos', email: 'librarian@ustp.edu.ph', password: 'short', password_confirmation: 'short' });
ok(r.status === 422, 'setup rejects a short password', r.status);
r = await api('POST', '/setup', { name: 'Maria Santos', email: 'librarian@ustp.edu.ph', password: 'library2026', password_confirmation: 'library2026', library_name: 'USTP Library', campus_name: 'Cagayan de Oro Campus' });
ok(r.status === 201 && r.data.token && r.data.user.role === 'admin', 'setup creates the librarian', JSON.stringify(r.data));
const admin = r.data.token;
r = await api('POST', '/setup', { name: 'X', email: 'x@x.com', password: 'library2026', password_confirmation: 'library2026' });
ok(r.status === 409, 'setup cannot run twice', r.status);
r = await api('POST', '/auth/login', { email: 'admin@opac.com', password: 'admin123' });
ok(r.status === 401, 'old hardcoded admin123 login is gone', r.status);
r = await api('POST', '/auth/login', { email: 'librarian@ustp.edu.ph', password: 'library2026' });
ok(r.status === 200 && r.data.user.role === 'admin', 'librarian signs in');

console.log('books');
const books = [
  { title: 'Database System Concepts', isbn: '978-0-07-802215-9', call_number: 'QA76.9 .D3 S5 2020', author_names: ['Abraham Silberschatz', 'Henry F. Korth'], subject_names: ['Computer Science', 'Databases'], publisher_name: 'McGraw-Hill', publication_year: 2019, format: 'Print', copy_count: 3, shelf_location: 'General Circulation, Shelf C-4' },
  { title: 'Noli Me Tangere', isbn: '9789710810736', call_number: 'PQ8897 .R5 N6 2006', author_names: ['Jose Rizal'], subject_names: ['Filipiniana', 'Literature'], publication_year: 2006, format: 'Print', copy_count: 2, shelf_location: 'Filipiniana, Shelf A-1' },
  { title: 'Clean Code', subtitle: 'A Handbook of Agile Software Craftsmanship', isbn: '9780132350884', call_number: 'QA76.76 .D47 M37 2009', author_names: ['Robert C. Martin'], subject_names: ['Computer Science', 'Programming'], publication_year: 2008, format: 'Print', copy_count: 1, shelf_location: 'General Circulation, Shelf C-7' },
];
const ids = [];
for (const b of books) {
  r = await api('POST', '/books', b, admin);
  ok(r.status === 201 && r.data.total_copies_count === b.copy_count, `add "${b.title}" with ${b.copy_count} copies`, JSON.stringify(r.data).slice(0, 300));
  ids.push(r.data.book_id);
}
r = await api('POST', '/books', { ...books[0], isbn: '9780078022159' }, admin);
ok(r.status === 422, 'same ISBN twice is refused', r.status);
r = await api('GET', '/books?q=QA76.9');
ok(r.status === 200 && r.data.total === 1, 'search by call number works (public)', JSON.stringify(r.data.total));
r = await api('GET', '/books?q=rizal');
ok(r.data.total === 1 && r.data.data[0].shelf_location === 'Filipiniana, Shelf A-1', 'search by author shows shelf', JSON.stringify(r.data.data?.[0]?.shelf_location));
r = await api('POST', '/books', { title: 'Hack', format: 'Print' });
ok(r.status === 401, 'guests cannot add books', r.status);

console.log('students');
r = await api('POST', '/auth/register', { name: 'Juan Dela Cruz', email: 'juan@student.ustp.edu.ph', password: 'secret12', student_id: '2023-00123', course: 'BSIT', year: '3rd Year' });
ok(r.status === 201 && r.data.user.role === 'student', 'student signs up', JSON.stringify(r.data));
const student = r.data.token;
r = await api('POST', '/auth/login', { email: '2023-00123', password: 'secret12' });
ok(r.status === 200, 'student signs in with student ID');
r = await api('GET', '/stats', null, student);
ok(r.status === 403, 'students cannot see admin stats', r.status);
r = await api('POST', '/auth/register', { name: 'Fake', email: 'f@x.com', password: 'secret12', role: 'admin' });
ok(r.status === 201 && r.data.user.role === 'student', 'sign up cannot make itself a librarian', JSON.stringify(r.data.user));

console.log('slips');
r = await api('POST', `/books/${ids[0]}/print-slip`, { material_type: 'Book' }, student);
ok(r.status === 201 && r.data.print_url && r.data.book.available_copies_count === 2, 'student prints a slip, one copy goes out', JSON.stringify(r.data).slice(0, 400));
const studentSlip = r.data;
ok(studentSlip.transaction.requester_name === 'Juan Dela Cruz' && studentSlip.transaction.course === 'BSIT', 'slip uses the student profile');
r = await call('GET', studentSlip.print_url);
ok(r.status === 200 && String(r.data).includes('REFERENCE ASSISTANCE SLIP') && String(r.data).includes('QA76.9 .D3 S5 2020'), 'signed slip page opens with call number');
ok(String(r.data).includes('data:image/png;base64,'), 'slip has the USTP logo embedded');
ok(String(r.data).includes('74mm 105mm'), 'slip page is A7 portrait');
r = await call('GET', studentSlip.print_url.replace(/signature=([0-9a-f])/, (m, c) => `signature=${c === 'a' ? 'b' : 'a'}`));
ok(r.status === 403, 'tampered slip link is refused', r.status);
r = await call('GET', `/print-slips/${studentSlip.transaction.print_transaction_id}`);
ok(r.status === 403, 'slip page without signature is refused', r.status);

r = await api('POST', `/books/${ids[2]}/print-slip`, { material_type: 'Book' });
ok(r.status === 422, 'guest must give a name and course', JSON.stringify(r.data));
r = await api('POST', `/books/${ids[2]}/print-slip`, { requester_name: 'Ana Reyes', course: 'BTLE', year: '2nd Year', material_type: 'Book' });
ok(r.status === 201 && r.data.book.available_copies_count === 0, 'guest prints, last copy goes out');
r = await api('POST', `/books/${ids[2]}/print-slip`, { requester_name: 'Ben', course: 'BSA' });
ok(r.status === 422 && /out/.test(r.data.errors?.copy?.[0]), 'no slip when every copy is out', JSON.stringify(r.data));
r = await api('POST', `/books/${ids[1]}/print-slip`, { requester_name: 'Walk-in Teacher', course: 'Faculty', material_type: 'Thesis/Dissertation' }, admin);
ok(r.status === 201 && r.data.transaction.user_id === null, 'librarian issues a slip for a walk-in');

r = await api('GET', '/my/print-slips', null, student);
ok(r.status === 200 && r.data.total === 1 && r.data.data[0].print_url, 'student sees only their own slips', JSON.stringify(r.data.total));
r = await api('GET', '/print-transactions?q=juan', null, admin);
ok(r.status === 200 && r.data.total === 1, 'slip search works (old barcode crash fixed)', JSON.stringify(r.data).slice(0, 200));
r = await api('GET', '/print-transactions?status=out', null, admin);
ok(r.data.total === 3, 'three slips are out', r.data.total);

console.log('ratings and favorites');
r = await api('PUT', `/books/${ids[0]}/rating`, { rating: 5, review: 'Very clear chapters on SQL.' }, student);
ok(r.status === 200 && r.data.ratings_count === 1 && r.data.ratings_avg_rating === 5 && r.data.my_rating === 5, 'student rates a book 5 stars', JSON.stringify(r.data));
r = await api('PUT', `/books/${ids[0]}/rating`, { rating: 4 }, student);
ok(r.status === 200 && r.data.ratings_count === 1 && r.data.my_rating === 4, 'rating again changes it, no duplicate', JSON.stringify(r.data));
r = await api('PUT', `/books/${ids[0]}/rating`, { rating: 6 }, student);
ok(r.status === 422, 'only 1 to 5 stars', r.status);
r = await api('PUT', `/books/${ids[0]}/rating`, { rating: 3 });
ok(r.status === 401, 'guests cannot rate', r.status);
r = await api('GET', `/books/${ids[0]}/ratings`);
ok(r.status === 200 && r.data.total === 1 && r.data.data[0].name === 'Juan D.', 'reviews are public with a short name', JSON.stringify(r.data.data?.[0]));
r = await api('POST', `/books/${ids[1]}/favorite`, null, student);
ok(r.status === 200 && r.data.is_favorite === true, 'student saves a favorite');
r = await api('POST', `/books/${ids[1]}/favorite`, null, student);
ok(r.status === 200, 'saving the same favorite twice is fine');
r = await api('GET', '/my/favorites', null, student);
ok(r.status === 200 && r.data.total === 1 && r.data.data[0].book_id === ids[1], 'my favorites lists it', JSON.stringify(r.data.total));
r = await api('GET', `/books/${ids[0]}`, null, student);
ok(r.data.my_rating === 4 && Number(r.data.is_favorite) === 0 && r.data.ratings_count === 1, 'book shows my rating and favorite flag', JSON.stringify({ my: r.data.my_rating, fav: r.data.is_favorite, n: r.data.ratings_count }));
r = await api('GET', '/books?sort=rating');
ok(r.data.data[0].book_id === ids[0] && Number(r.data.data[0].ratings_avg_rating) === 4, 'top rated sort puts it first', JSON.stringify(r.data.data?.[0]?.title));
r = await api('GET', '/my/favorites');
ok(r.status === 401, 'favorites need sign in', r.status);
r = await api('GET', '/stats', null, admin);
ok(r.data.top_rated?.[0]?.book_id === ids[0] && r.data.total_ratings === 1, 'dashboard shows top rated', JSON.stringify(r.data.top_rated));
r = await api('GET', `/books/${ids[0]}/ratings`, null, admin);
const ratingId = r.data.data[0].rating_id;
ok(r.data.data[0].name === 'Juan Dela Cruz', 'librarian sees the full name');
r = await api('DELETE', `/ratings/${ratingId}`, null, student);
ok(r.status === 403, 'students cannot delete other reviews', r.status);
r = await api('DELETE', `/ratings/${ratingId}`, null, admin);
ok(r.status === 200 && r.data.ratings_count === 0, 'librarian removes a review', JSON.stringify(r.data));
r = await api('DELETE', `/books/${ids[1]}/favorite`, null, student);
ok(r.status === 200 && r.data.is_favorite === false, 'student removes a favorite');

console.log('isbn lookup guards');
r = await api('GET', '/isbn/9780132350885', null, admin);
ok(r.status === 422 && r.data.checksum === false, 'mistyped isbn is caught before going online', JSON.stringify(r.data));
r = await api('GET', '/isbn/12345', null, admin);
ok(r.status === 422, 'too short isbn is refused', r.status);
r = await api('GET', '/isbn/9780132350884', null, student);
ok(r.status === 403, 'only the librarian can look up isbns', r.status);

r = await api('POST', `/print-transactions/${studentSlip.transaction.print_transaction_id}/return`, null, admin);
ok(r.status === 200 && r.data.returned_at, 'librarian marks a slip returned');
r = await api('GET', `/books/${ids[0]}`);
ok(r.data.available_copies_count === 3, 'returned copy is back on the shelf', r.data.available_copies_count);
r = await api('POST', `/books/${ids[2]}/return-copy`, null, admin);
ok(r.status === 200 && r.data.available_copies_count === 1, 'return-copy puts the copy back');
r = await api('GET', '/print-transactions?status=out', null, admin);
ok(r.data.total === 1, 'return-copy also closed its slip', r.data.total);

console.log('dashboard, export, settings, accounts');
r = await api('GET', '/stats', null, admin);
ok(r.status === 200 && r.data.print_slips === 3 && r.data.daily.length === 14 && r.data.slips_today === 3, 'stats add up', JSON.stringify({ ps: r.data.print_slips, today: r.data.slips_today, daily: r.data.daily?.length }));
ok(r.data.by_course.length === 3 && r.data.top_books.length === 3, 'stats by course and top books');
const csv = await fetch(BASE + '/api/v1/print-transactions/export', { headers: { Authorization: `Bearer ${admin}` } });
const csvText = await csv.text();
ok(csv.status === 200 && csvText.includes('Slip No.') && csvText.split('\n').length >= 4, 'CSV export downloads', csv.status);
r = await api('PUT', '/settings', { slip_orientation: 'landscape', campus_name: 'Claveria Campus', allow_guest_slips: false }, admin);
ok(r.status === 200 && r.data.slip_orientation === 'landscape' && r.data.allow_guest_slips === '0', 'settings save');
r = await call('GET', studentSlip.print_url);
ok(String(r.data).includes('105mm 74mm') && String(r.data).includes('Claveria Campus'), 'slip follows the landscape setting and campus');
r = await api('POST', `/books/${ids[1]}/print-slip`, { requester_name: 'Guest', course: 'BSIT' });
ok(r.status === 401, 'guest slips can be switched off', r.status);
await api('PUT', '/settings', { slip_orientation: 'portrait', allow_guest_slips: true }, admin);
r = await api('GET', '/users?q=2023-00123', null, admin);
ok(r.data.total === 1 && r.data.data[0].print_transactions_count === 1, 'people search by student ID with slip count');
const juanId = r.data.data[0].id;
r = await api('PUT', `/users/${juanId}`, { password: 'newpass99' }, admin);
ok(r.status === 200, 'librarian resets a password');
r = await api('POST', '/auth/login', { email: 'juan@student.ustp.edu.ph', password: 'newpass99' });
ok(r.status === 200, 'student signs in with the reset password');
r = await api('GET', '/users?role=admin', null, admin);
const adminId = r.data.data[0].id;
r = await api('DELETE', `/users/${adminId}`, null, admin);
ok(r.status === 422, 'librarian cannot delete their own account', r.status);
r = await api('PUT', '/auth/me', { course: 'BSIT', year: '4th Year' }, student);
ok(r.status === 401, 'a password reset signs the student out everywhere', r.status);
r = await api('POST', '/auth/logout', null, admin);
ok(r.status === 200, 'sign out');
r = await api('GET', '/stats', null, admin);
ok(r.status === 401, 'signed out token no longer works', r.status);
r = await call('GET', '/');
ok(r.status === 200 && String(r.data).includes('/build/assets/app-'), 'catalog page loads the built screens');

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
