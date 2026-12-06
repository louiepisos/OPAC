<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Book;
use App\Models\Setting;
use GuzzleHttp\Client;
use GuzzleHttp\Promise\Utils;
use Illuminate\Http\JsonResponse;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Str;

// fills in a book from its isbn so the librarian types less.
// it asks google books and open library at the same time (slow internet is
// common at school), merges what they know, and remembers the answer.
class IsbnLookupController extends Controller
{
    private const CACHE_DAYS = 30;
    private const LANGUAGES = [
        'en' => 'English', 'eng' => 'English', 'fil' => 'Filipino', 'tl' => 'Filipino', 'tgl' => 'Tagalog',
        'es' => 'Spanish', 'spa' => 'Spanish', 'ceb' => 'Cebuano', 'ja' => 'Japanese', 'jpn' => 'Japanese',
        'zh' => 'Chinese', 'chi' => 'Chinese', 'fr' => 'French', 'fre' => 'French', 'de' => 'German', 'ger' => 'German',
        'ko' => 'Korean', 'kor' => 'Korean', 'ar' => 'Arabic', 'ara' => 'Arabic', 'id' => 'Indonesian', 'ind' => 'Indonesian',
    ];

    private bool $sawCertError = false;

    public function show(string $isbn): JsonResponse
    {
        @set_time_limit(120);

        $clean = $this->normalizeIsbn($isbn);
        if (!$clean || !in_array(strlen($clean), [10, 13], true)) {
            return response()->json(['message' => 'An ISBN has 10 or 13 digits. Check the number on the back of the book.'], 422);
        }
        if (!$this->checksumOk($clean)) {
            return response()->json([
                'message' => 'This ISBN looks mistyped: its last digit does not match the others. Check the number again.',
                'checksum' => false,
            ], 422);
        }

        [$isbn10, $isbn13] = $this->variants($clean);
        $existing = $this->existingBook([$clean, $isbn10, $isbn13]);

        $cacheKey = 'isbn-lookup:' . ($isbn13 ?: $isbn10);
        // ?fresh=1 asks the internet again instead of using the remembered answer
        $cached = request()->boolean('fresh') ? null : Cache::get($cacheKey);
        $offline = false;

        if ($cached) {
            $book = $cached['book'];
            $sources = $cached['sources'];
        } else {
            [$book, $sources, $offline] = $this->lookup($isbn10, $isbn13);
            if ($book) {
                Cache::put($cacheKey, ['book' => $book, 'sources' => $sources], now()->addDays(self::CACHE_DAYS));
            }
        }

        $base = [
            'isbn'          => $isbn13 ?: $clean,
            'isbn10'        => $isbn10,
            'isbn13'        => $isbn13,
            'duplicate'     => (bool) $existing,
            'existing_book' => $existing,
        ];

        if (!$book) {
            return response()->json($base + [
                'message' => $offline
                    ? 'Some book databases did not answer (slow internet or too many lookups). Press Fetch again in a minute, or type the details in by hand.'
                    : 'Google Books and Open Library have no record of this ISBN. Type the details in by hand.',
                'offline' => $offline,
            ], $offline ? 503 : 404);
        }

        $book['isbn'] = $isbn13 ?: $clean;

        return response()->json($base + ['book' => $book, 'sources' => $sources, 'cached' => (bool) $cached]);
    }

    // ---------- asking the book databases ----------

    private function lookup(?string $isbn10, ?string $isbn13): array
    {
        $started = microtime(true);
        $main = $isbn13 ?: $isbn10;
        $keys = implode(',', array_map(fn ($i) => "ISBN:{$i}", array_filter([$isbn13, $isbn10])));

        // a free google books api key (settings) avoids "too many requests" on a shared school connection
        $googleQuery = array_filter(['q' => "isbn:{$main}", 'maxResults' => 1, 'key' => Setting::getValue('google_books_key') ?: null]);
        $first = $this->fetchAll([
            'google'   => ['https://www.googleapis.com/books/v1/volumes', $googleQuery],
            'ol_data'  => ['https://openlibrary.org/api/books', ['bibkeys' => $keys, 'format' => 'json', 'jscmd' => 'data']],
            'ol_find'  => ['https://openlibrary.org/search.json', ['isbn' => $main, 'limit' => 1, 'fields' => 'key,title,subtitle,author_name,author_key,publisher,first_publish_year,subject,language,ddc,cover_i']],
        ]);

        $google = $this->fromGoogle($first['google']['json'] ?? null);
        $olData = $this->fromOpenLibraryData($first['ol_data']['json'] ?? null);
        $olFind = $this->fromOpenLibrarySearch($first['ol_find']['json'] ?? null);

        // an edition title that shares no real word with the work title was vandalised
        if ($olData && $olFind && !$this->titlesAgree($olData['title'], $olFind['title'])) {
            Log::info('isbn lookup: ignoring an open library edition that looks vandalised', ['title' => $olData['title']]);
            $olData = null;
        }

        // if any source failed (timeout, too many requests) a miss is not a real "not found"
        $offline = collect($first)->contains(fn ($r) => $r['error'] !== null);
        $book = $this->merge($google, $olData, $olFind);
        if (!$book) {
            return [null, [], $offline];
        }

        // open library sometimes keeps the authors only on the "work", not the edition
        if (empty($book['author_names'])) {
            $book['author_names'] = $this->authorsFromWork($main);
        }

        // author bios and the long description are extras: skip them when the internet is slow
        [$book['author_details'], $workDescription] = (microtime(true) - $started) < 12
            ? $this->authorDetailsAndWork(
                $book['author_names'],
                array_merge($olData['author_keys'] ?? [], $olFind['author_keys'] ?? []),
                empty($book['description']) ? ($olFind['work_key'] ?? null) : null
            )
            : [array_map(fn ($n) => ['name' => $n], $book['author_names']), ''];
        if (empty($book['description']) && $workDescription) {
            $book['description'] = $workDescription;
        }

        $sources = array_values(array_filter([
            $google ? 'Google Books' : null,
            ($olData || $olFind) ? 'Open Library' : null,
        ]));

        return [$book, $sources, false];
    }

    // every request at the same time; one slow or broken source never stops the others
    private function fetchAll(array $requests, bool $verify = true, bool $isRetry = false): array
    {
        $client = new Client([
            'timeout'         => 25,
            'connect_timeout' => 20,
            'http_errors'     => false,
            'verify'          => $verify,
            'headers'         => ['Accept' => 'application/json', 'User-Agent' => 'OPAC-Library-Catalog/2.0'],
        ]);

        $promises = [];
        foreach ($requests as $name => [$url, $query]) {
            $promises[$name] = $client->getAsync($url, ['query' => $query]);
        }

        $out = [];
        $retry = [];
        $again = [];
        foreach (Utils::settle($promises)->wait() as $name => $result) {
            if ($result['state'] === 'fulfilled') {
                $status = $result['value']->getStatusCode();
                $json = json_decode((string) $result['value']->getBody(), true);
                $out[$name] = ['status' => $status, 'json' => $status === 200 ? $json : null, 'error' => $status >= 500 || $status === 429 ? "HTTP {$status}" : null];
                if ($status === 429) {
                    Log::info('isbn lookup: rate limited', ['source' => $name]);
                }
            } else {
                $message = $result['reason'] instanceof \Throwable ? $result['reason']->getMessage() : 'failed';
                $out[$name] = ['status' => 0, 'json' => null, 'error' => $message];
                if ($verify && $this->isCertError($message)) {
                    $retry[$name] = $requests[$name];
                } elseif (!$isRetry && $this->isConnectionError($message)) {
                    $again[$name] = $requests[$name];
                }
                Log::warning('isbn lookup: source failed', ['source' => $name, 'error' => Str::limit($message, 200)]);
            }
        }

        // php installs without a certificate list fail https; book data is public, so try once without the check
        if ($retry) {
            $this->sawCertError = true;
            $out = array_merge($out, $this->fetchAll($retry, false, $isRetry));
        }
        // slow school internet: one more try for sources that timed out
        if ($again) {
            $out = array_merge($out, $this->fetchAll($again, $verify, true));
        }

        return $out;
    }

    private function fetchOne(string $url, array $query = []): ?array
    {
        $result = $this->fetchAll(['one' => [$url, $query]], !$this->sawCertError);

        return $result['one']['json'] ?? null;
    }

    // ---------- reading each source ----------

    private function fromGoogle(?array $json): ?array
    {
        $info = $json['items'][0]['volumeInfo'] ?? null;
        if (!$info || empty($info['title'])) {
            return null;
        }

        $cover = $info['imageLinks']['thumbnail'] ?? $info['imageLinks']['smallThumbnail'] ?? '';
        $cover = $cover ? str_replace('&edge=curl', '', preg_replace('/^http:/', 'https:', $cover)) : '';

        return [
            'title'          => $info['title'],
            'subtitle'       => $info['subtitle'] ?? '',
            'author_names'   => array_values(array_filter($info['authors'] ?? [])),
            'publisher_name' => $info['publisher'] ?? '',
            'published'      => $info['publishedDate'] ?? null,
            'description'    => $this->shortText($info['description'] ?? '', 2000),
            'cover_image_url' => $cover,
            'subjects'       => $info['categories'] ?? [],
            'language'       => self::LANGUAGES[strtolower($info['language'] ?? '')] ?? '',
            'pages'          => $info['pageCount'] ?? null,
        ];
    }

    private function fromOpenLibraryData(?array $json): ?array
    {
        $data = is_array($json) ? (array_values($json)[0] ?? null) : null;
        if (!$data || empty($data['title'])) {
            return null;
        }

        $authors = [];
        $keys = [];
        foreach ($data['authors'] ?? [] as $a) {
            if (!empty($a['name'])) {
                $authors[] = $a['name'];
                $keys[$a['name']] = preg_match('#/authors/(OL\w+A)#', $a['url'] ?? '', $m) ? $m[1] : null;
            }
        }

        $lc = $data['classifications']['lc_classifications'][0] ?? '';
        $ddc = $data['classifications']['dewey_decimal_class'][0] ?? '';
        $excerpt = $data['excerpts'][0]['text'] ?? '';

        return [
            'title'          => $data['title'],
            'subtitle'       => $data['subtitle'] ?? '',
            'author_names'   => $authors,
            'author_keys'    => $keys,
            'publisher_name' => $data['publishers'][0]['name'] ?? '',
            'published'      => $data['publish_date'] ?? null,
            'description'    => $this->shortText(is_string($excerpt) ? $excerpt : '', 2000),
            'cover_image_url' => $data['cover']['large'] ?? $data['cover']['medium'] ?? '',
            'subjects'       => array_map(fn ($s) => is_array($s) ? ($s['name'] ?? '') : (string) $s, $data['subjects'] ?? []),
            'call_number'    => $lc ? trim($lc) : ($ddc ? trim($ddc) : ''),
            'call_number_from' => $lc ? 'Library of Congress' : ($ddc ? 'Dewey Decimal' : ''),
            'pages'          => $data['number_of_pages'] ?? null,
        ];
    }

    private function fromOpenLibrarySearch(?array $json): ?array
    {
        $doc = $json['docs'][0] ?? null;
        if (!$doc || empty($doc['title'])) {
            return null;
        }

        $names = $doc['author_name'] ?? [];
        $keys = [];
        foreach ($names as $i => $name) {
            $keys[$name] = $doc['author_key'][$i] ?? null;
        }
        // a work lists every language it was printed in, so only trust a single one
        $lang = count($doc['language'] ?? []) === 1 ? $doc['language'][0] : '';

        return [
            'title'          => $doc['title'],
            'subtitle'       => $doc['subtitle'] ?? '',
            'author_names'   => $names,
            'author_keys'    => $keys,
            // the search lists every edition's publisher; one is only right if there is one
            'publisher_name' => count($doc['publisher'] ?? []) === 1 ? $doc['publisher'][0] : '',
            'published'      => isset($doc['first_publish_year']) ? (string) $doc['first_publish_year'] : null,
            'description'    => '',
            'cover_image_url' => !empty($doc['cover_i']) ? "https://covers.openlibrary.org/b/id/{$doc['cover_i']}-L.jpg" : '',
            'subjects'       => $doc['subject'] ?? [],
            'language'       => self::LANGUAGES[strtolower($lang)] ?? '',
            'call_number'    => isset($doc['ddc'][0]) ? (string) $doc['ddc'][0] : '',
            'call_number_from' => isset($doc['ddc'][0]) ? 'Dewey Decimal' : '',
            'work_key'       => $doc['key'] ?? null,
        ];
    }

    // ---------- putting it together ----------

    private function merge(?array ...$sources): ?array
    {
        // a record whose title is an ad was vandalised; don't trust any of it
        $sources = array_values(array_filter($sources, fn ($s) => $s && !$this->looksLikeSpam((string) ($s['title'] ?? ''))));
        if (!$sources) {
            return null;
        }
        // the first source with a value, skipping vandalised (spam) records
        $pick = function (string $field) use ($sources) {
            foreach ($sources as $s) {
                if (!empty($s[$field]) && !(is_string($s[$field]) && $this->looksLikeSpam($s[$field]))) {
                    return $s[$field];
                }
            }
            return '';
        };

        // authors: the first source that has them (mixing sources makes duplicates)
        $authors = [];
        foreach ($sources as $s) {
            if (!empty($s['author_names'])) {
                $authors = $s['author_names'];
                break;
            }
        }

        // covers: open library large covers are sharper, google is the backup
        $cover = '';
        foreach ([$sources[1] ?? null, $sources[2] ?? null, $sources[0]] as $s) {
            if ($s && !empty($s['cover_image_url'])) {
                $cover = $s['cover_image_url'];
                break;
            }
        }

        $published = $pick('published');
        $callFrom = '';
        $call = '';
        foreach ($sources as $s) {
            if (!empty($s['call_number'])) {
                $call = $s['call_number'];
                $callFrom = $s['call_number_from'] ?? '';
                break;
            }
        }

        // some records already put the subtitle inside the title
        $title = trim($pick('title'));
        $subtitle = trim($pick('subtitle'));
        if ($subtitle !== '' && stripos($title, $subtitle) !== false) {
            $title = trim(preg_replace('/\s*[:\-]\s*' . preg_quote($subtitle, '/') . '\s*$/i', '', $title)) ?: $title;
        }

        return [
            'title'            => $title,
            'subtitle'         => $subtitle,
            'author_names'     => $this->cleanNames($authors),
            'publisher_name'   => $pick('publisher_name'),
            'published_date'   => $this->normalizePublishedDate($published ?: null),
            'publication_year' => $this->yearFromDate($published ?: null),
            'description'      => $pick('description'),
            'cover_image_url'  => $cover,
            'subject_names'    => $this->cleanSubjects(array_merge(...array_map(fn ($s) => $s['subjects'] ?? [], $sources))),
            'language'         => $pick('language'),
            'call_number'      => $call,
            'call_number_from' => $callFrom,
            'pages'            => $pick('pages') ?: null,
        ];
    }

    private function authorsFromWork(string $isbn): array
    {
        $edition = $this->fetchOne("https://openlibrary.org/isbn/{$isbn}.json");
        $workKey = $edition['works'][0]['key'] ?? null;
        $authorRefs = $edition['authors'] ?? [];
        if (!$authorRefs && $workKey) {
            $work = $this->fetchOne("https://openlibrary.org{$workKey}.json");
            $authorRefs = array_map(fn ($a) => $a['author'] ?? $a, $work['authors'] ?? []);
        }

        $requests = [];
        foreach (array_slice($authorRefs, 0, 6) as $i => $ref) {
            if (!empty($ref['key'])) {
                $requests["a{$i}"] = ["https://openlibrary.org{$ref['key']}.json", []];
            }
        }
        if (!$requests) {
            return !empty($edition['by_statement']) ? [trim($edition['by_statement'], " .")] : [];
        }

        $names = [];
        foreach ($this->fetchAll($requests, !$this->sawCertError) as $r) {
            if (!empty($r['json']['name'])) {
                $names[] = $r['json']['name'];
            }
        }

        return $this->cleanNames($names);
    }

    // birth, death and a short bio for new authors, plus the book description
    // from the open library "work" when google had none. all at the same time.
    private function authorDetailsAndWork(array $names, array $keys, ?string $workKey): array
    {
        $requests = [];
        foreach (array_slice($names, 0, 4) as $name) {
            if (!empty($keys[$name])) {
                $requests[$name] = ["https://openlibrary.org/authors/{$keys[$name]}.json", []];
            }
        }
        if ($workKey && preg_match('#^/works/OL\w+W$#', $workKey)) {
            $requests['__work'] = ["https://openlibrary.org{$workKey}.json", []];
        }
        $found = $requests ? $this->fetchAll($requests, !$this->sawCertError) : [];

        $work = $found['__work']['json']['description'] ?? '';
        $work = is_array($work) ? ($work['value'] ?? '') : $work;
        $workDescription = $this->looksLikeSpam((string) $work) ? '' : $this->shortText((string) $work, 2000);

        $details = array_map(function ($name) use ($found) {
            $data = $found[$name]['json'] ?? null;
            if (!$data) {
                return ['name' => $name];
            }
            $bio = $data['bio'] ?? '';
            if (is_array($bio)) {
                $bio = $bio['value'] ?? '';
            }

            return array_filter([
                'name'       => $name,
                'birth_date' => $this->normalizeAuthorDate($data['birth_date'] ?? null),
                'death_date' => $this->normalizeAuthorDate($data['death_date'] ?? null),
                'bio'        => $this->shortText($bio, 700),
            ], fn ($v) => $v !== null && $v !== '');
        }, $names);

        return [$details, $workDescription];
    }

    private function cleanNames(array $names): array
    {
        $seen = [];
        $out = [];
        foreach ($names as $name) {
            $name = trim(preg_replace('/\s+/', ' ', (string) $name), " .,;");
            // "Rizal, Jose" -> "Jose Rizal"
            if (substr_count($name, ',') === 1 && !preg_match('/\b(inc|ltd|jr|sr|ii|iii)\b/i', $name)) {
                [$last, $first] = array_map('trim', explode(',', $name));
                if ($first !== '' && !preg_match('/\d/', $first)) {
                    $name = "{$first} {$last}";
                }
            }
            $key = strtolower(preg_replace('/[^a-z]/i', '', $name));
            if ($name !== '' && $key !== '' && !isset($seen[$key])) {
                $seen[$key] = true;
                $out[] = $name;
            }
        }

        return array_slice($out, 0, 8);
    }

    private function cleanSubjects(array $subjects): array
    {
        $seen = [];
        $out = [];
        foreach ($subjects as $subject) {
            // google gives "Computers / Databases / General"
            foreach (explode('/', (string) $subject) as $part) {
                $part = trim(preg_replace('/\s+/', ' ', $part), " .,;-");
                $key = strtolower($part);
                if ($part === '' || isset($seen[$key]) || in_array($key, ['general', 'fiction, general'], true)) {
                    continue;
                }
                if (strlen($part) > 40 || preg_match('/\d|[_:=()\[\]]|^(nyt|accessible|protected|in library|overdrive|open syllabus)/i', $part)) {
                    continue;
                }
                $seen[$key] = true;
                $out[] = Str::title($part) === strtoupper($part) ? $part : ucfirst($part);
            }
        }

        return array_slice($out, 0, 5);
    }

    // ---------- isbn helpers ----------

    private function normalizeIsbn(string $isbn): ?string
    {
        $isbn = strtoupper(preg_replace('/[^0-9Xx]/', '', $isbn));

        return $isbn === '' ? null : $isbn;
    }

    private function checksumOk(string $isbn): bool
    {
        if (strlen($isbn) === 10) {
            if (!preg_match('/^\d{9}[\dX]$/', $isbn)) {
                return false;
            }
            $sum = 0;
            for ($i = 0; $i < 10; $i++) {
                $digit = $isbn[$i] === 'X' ? 10 : (int) $isbn[$i];
                $sum += $digit * (10 - $i);
            }
            return $sum % 11 === 0;
        }
        if (!preg_match('/^\d{13}$/', $isbn)) {
            return false;
        }
        $sum = 0;
        for ($i = 0; $i < 12; $i++) {
            $sum += (int) $isbn[$i] * ($i % 2 ? 3 : 1);
        }
        return (10 - $sum % 10) % 10 === (int) $isbn[12];
    }

    // the same book as isbn-10 and isbn-13
    private function variants(string $isbn): array
    {
        if (strlen($isbn) === 10) {
            $core = '978' . substr($isbn, 0, 9);
            $sum = 0;
            for ($i = 0; $i < 12; $i++) {
                $sum += (int) $core[$i] * ($i % 2 ? 3 : 1);
            }
            return [$isbn, $core . ((10 - $sum % 10) % 10)];
        }
        if (strpos($isbn, '978') === 0) {
            $core = substr($isbn, 3, 9);
            $sum = 0;
            for ($i = 0; $i < 9; $i++) {
                $sum += (int) $core[$i] * (10 - $i);
            }
            $check = (11 - $sum % 11) % 11;
            return [$core . ($check === 10 ? 'X' : $check), $isbn];
        }

        return [null, $isbn];
    }

    private function existingBook(array $isbns): ?array
    {
        $isbns = array_filter(array_unique($isbns));
        $books = Book::whereNotNull('isbn')->withCount('copies')->get(['book_id', 'title', 'isbn']);
        foreach ($books as $book) {
            if (in_array($this->normalizeIsbn((string) $book->isbn), $isbns, true)) {
                return ['book_id' => $book->book_id, 'title' => $book->title, 'isbn' => $book->isbn, 'copies' => $book->copies_count];
            }
        }

        return null;
    }

    private function isConnectionError(string $message): bool
    {
        return Str::contains($message, ['cURL error 28', 'cURL error 7:', 'cURL error 6:', 'cURL error 35', 'cURL error 56', 'timed out']);
    }

    // open library is edited by the public and sometimes gets ad spam in titles
    private function looksLikeSpam(string $text): bool
    {
        return (bool) preg_match('/(discount|promo|coupon|bonus|% ?off|https?:\/\/|www\.|casino|crypto|earn2trade|\bcode\s+"|free shipping|(partner|referral|invite|invitation|sign ?up|affiliate|bonus|voucher) code|\bcode\s*$)/i', $text);
    }

    private function titlesAgree(string $a, string $b): bool
    {
        $words = fn ($t) => array_filter(preg_split('/[^a-z0-9]+/', strtolower($t)), fn ($w) => strlen($w) >= 4);
        $wa = $words($a);
        $wb = $words($b);
        // very short titles ("It", "Dune") can't be compared this way
        if (!$wa || !$wb) {
            return true;
        }

        return (bool) array_intersect($wa, $wb);
    }

    private function isCertError(string $message): bool
    {
        return Str::contains($message, ['cURL error 60', 'SSL certificate problem', 'unable to get local issuer certificate']);
    }

    // ---------- small text helpers ----------

    private function normalizePublishedDate(?string $date): ?string
    {
        if (!$date) {
            return null;
        }
        if (preg_match('/^\d{4}-\d{2}-\d{2}$/', $date)) {
            return $date;
        }
        if (preg_match('/^\d{4}-\d{2}$/', $date)) {
            return $date . '-01';
        }
        $timestamp = strtotime($date);
        if ($timestamp !== false && preg_match('/[a-z]/i', $date)) {
            return date('Y-m-d', $timestamp);
        }
        if (preg_match('/(\d{4})/', $date, $m)) {
            return $m[1] . '-01-01';
        }

        return null;
    }

    private function normalizeAuthorDate(?string $date): ?string
    {
        if (!$date) {
            return null;
        }
        if (preg_match('/^\d{4}-\d{2}-\d{2}$/', $date)) {
            return $date;
        }
        if (preg_match('/^\d{4}$/', trim($date))) {
            return trim($date) . '-01-01';
        }
        $timestamp = strtotime($date);
        if ($timestamp !== false) {
            return date('Y-m-d', $timestamp);
        }
        if (preg_match('/(\d{4})/', $date, $m)) {
            return $m[1] . '-01-01';
        }

        return null;
    }

    private function yearFromDate(?string $date): ?int
    {
        return $date && preg_match('/(\d{4})/', $date, $m) ? (int) $m[1] : null;
    }

    private function shortText(?string $text, int $max): string
    {
        $text = html_entity_decode(strip_tags(str_replace(['<br>', '<br/>', '<br />', '</p>'], "\n", (string) $text)), ENT_QUOTES | ENT_HTML5, 'UTF-8');
        $text = trim(preg_replace("/[ \t]+/", ' ', preg_replace("/\n{3,}/", "\n\n", $text)));

        return mb_strlen($text) <= $max ? $text : rtrim(mb_substr($text, 0, $max)) . '…';
    }
}
