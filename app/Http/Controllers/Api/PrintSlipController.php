<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Book;
use App\Models\Copy;
use App\Models\PrintTransaction;
use App\Models\Setting;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\URL;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;

class PrintSlipController extends Controller
{
    public const MATERIAL_TYPES = ['Book', 'Periodicals', 'Thesis/Dissertation', 'Others'];

    // librarian: every slip, with search and filters
    public function index(Request $request): JsonResponse
    {
        $page = $this->filtered($request)->paginate(min((int) $request->query('per_page', 20), 100));
        $page->getCollection()->transform(fn ($slip) => $this->withUrl($slip));

        return response()->json($page);
    }

    // student: only their own slips
    public function mine(Request $request): JsonResponse
    {
        $page = PrintTransaction::with(['book.authors', 'copy'])
            ->where('user_id', $request->user()->id)
            ->latest('printed_at')
            ->latest('print_transaction_id')
            ->paginate(min((int) $request->query('per_page', 20), 100));
        $page->getCollection()->transform(fn ($slip) => $this->withUrl($slip));

        return response()->json($page);
    }

    // librarian: download the filtered list as a csv for reports
    public function export(Request $request)
    {
        $rows = $this->filtered($request)->limit(5000)->get();
        $name = 'reference-slips-' . now()->format('Y-m-d') . '.csv';

        return response()->streamDownload(function () use ($rows) {
            $out = fopen('php://output', 'w');
            fwrite($out, "\xEF\xBB\xBF"); // so excel reads the accents right
            fputcsv($out, ['Slip No.', 'Printed', 'Returned', 'Title', 'Call Number', 'Requester', 'Student ID', 'Course', 'Year', 'Material', 'Location']);
            foreach ($rows as $slip) {
                fputcsv($out, [
                    $slip->slip_number,
                    optional($slip->printed_at)->format('Y-m-d H:i'),
                    optional($slip->returned_at)->format('Y-m-d H:i'),
                    optional($slip->book)->title,
                    optional($slip->book)->call_number,
                    $slip->requester_name,
                    $slip->student_id,
                    $slip->course,
                    $slip->year,
                    $slip->material_type,
                    optional($slip->copy)->location,
                ]);
            }
            fclose($out);
        }, $name, ['Content-Type' => 'text/csv; charset=UTF-8']);
    }

    public function store(Request $request, int $bookId): JsonResponse
    {
        $book = Book::findOrFail($bookId);

        // the screen sends a token when someone is signed in, guests have none
        $user = auth('sanctum')->user();
        $isAdmin = $user && $user->role === 'admin';

        if (!$user && Setting::getValue('allow_guest_slips', '1') !== '1') {
            return response()->json(['message' => 'Please sign in to request a slip.'], 401);
        }

        $data = $request->validate([
            'requester_name'  => ($user && !$isAdmin) ? 'nullable|string|max:255' : 'required|string|max:255',
            'requester_email' => 'nullable|email|max:255',
            'student_id'      => 'nullable|string|max:100',
            'course'          => ($user && !$isAdmin) ? 'nullable|string|max:255' : 'required|string|max:255',
            'year'            => 'nullable|string|max:50',
            'material_type'   => 'nullable|in:' . implode(',', self::MATERIAL_TYPES),
        ], [
            'requester_name.required' => 'Please type the name of the person borrowing.',
            'course.required'         => 'Please choose a college, course or department.',
        ]);

        // a signed in student always prints with their own profile
        if ($user && !$isAdmin) {
            $data = array_merge($data, [
                'requester_name'  => $user->name,
                'requester_email' => $user->email,
                'student_id'      => $user->student_id,
                'course'          => $user->course ?: ($data['course'] ?? null),
                'year'            => $user->year,
            ]);
        }

        $slip = DB::transaction(function () use ($book, $data, $user, $isAdmin) {
            $copy = Copy::where('book_id', $book->book_id)
                ->where('status', 'Available')
                ->oldest('copy_id')
                ->lockForUpdate()
                ->first();

            if (!$copy) {
                throw ValidationException::withMessages([
                    'copy' => 'All copies of this book are out right now.',
                ]);
            }

            $copy->update(['status' => 'Checked Out']);

            return PrintTransaction::create([
                'book_id'         => $book->book_id,
                'copy_id'         => $copy->copy_id,
                'user_id'         => ($user && !$isAdmin) ? $user->id : null,
                'slip_number'     => $this->slipNumber(),
                'requester_name'  => $data['requester_name'] ?? null,
                'requester_email' => $data['requester_email'] ?? null,
                'student_id'      => $data['student_id'] ?? null,
                'course'          => $data['course'] ?? null,
                'year'            => $data['year'] ?? null,
                'material_type'   => $data['material_type'] ?? 'Book',
                'printed_at'      => now(),
            ]);
        });

        $slip->load(['book.authors', 'copy']);

        return response()->json([
            'message'     => 'Reference assistance slip ready.',
            'print_url'   => $this->printUrl($slip),
            'transaction' => $this->withUrl($slip),
            'book'        => BookController::inventoryQuery()->findOrFail($book->book_id),
        ], 201);
    }

    // librarian: the borrowed copy came back, put it on the shelf again
    public function markReturned(int $id): JsonResponse
    {
        $slip = PrintTransaction::with('copy')->findOrFail($id);

        DB::transaction(function () use ($slip) {
            if (!$slip->returned_at) {
                $slip->update(['returned_at' => now()]);
            }
            if ($slip->copy && $slip->copy->status === 'Checked Out') {
                $slip->copy->update(['status' => 'Available']);
            }
        });

        return response()->json($this->withUrl($slip->fresh(['book.authors', 'copy'])));
    }

    // the slip page itself. it only opens from a signed link
    public function show(int $id)
    {
        $slip = PrintTransaction::with([
            'book.authors',
            'book.publisher',
            'book.subjects',
            'copy',
            'user',
        ])->findOrFail($id);

        $settings = Setting::allValues();
        $orientation = in_array(request('orientation'), ['portrait', 'landscape'], true)
            ? request('orientation')
            : $settings['slip_orientation'];

        return response()->view('print-slip', [
            'transaction' => $slip,
            'settings'    => $settings,
            'orientation' => $orientation,
            'autoPrint'   => request()->has('auto'),
            'logo'        => $this->logoDataUri(),
        ]);
    }

    private function filtered(Request $request)
    {
        $query = PrintTransaction::with(['book.authors', 'copy', 'user'])
            ->latest('printed_at')
            ->latest('print_transaction_id');

        if ($status = $request->query('status')) {
            if ($status === 'out') {
                $query->whereNull('returned_at');
            } elseif ($status === 'returned') {
                $query->whereNotNull('returned_at');
            }
        }
        if ($from = $request->query('from')) {
            $query->where('printed_at', '>=', Carbon::parse($from)->startOfDay());
        }
        if ($to = $request->query('to')) {
            $query->where('printed_at', '<=', Carbon::parse($to)->endOfDay());
        }
        if ($course = $request->query('course')) {
            $query->where('course', $course);
        }
        if ($term = trim((string) $request->query('q', ''))) {
            $query->where(function ($q) use ($term) {
                $q->where('slip_number', 'like', "%{$term}%")
                    ->orWhere('requester_name', 'like', "%{$term}%")
                    ->orWhere('requester_email', 'like', "%{$term}%")
                    ->orWhere('student_id', 'like', "%{$term}%")
                    ->orWhere('course', 'like', "%{$term}%")
                    ->orWhereHas('book', function ($bookQuery) use ($term) {
                        $bookQuery->where('title', 'like', "%{$term}%")
                            ->orWhere('isbn', 'like', "%{$term}%")
                            ->orWhere('call_number', 'like', "%{$term}%");
                    });
            });
        }

        return $query;
    }

    private function withUrl(PrintTransaction $slip): PrintTransaction
    {
        $slip->setAttribute('print_url', $this->printUrl($slip));
        return $slip;
    }

    // relative signed link, so it works from 127.0.0.1 and from lan pcs
    private function printUrl(PrintTransaction $slip): string
    {
        return URL::signedRoute('print-slip', ['id' => $slip->print_transaction_id], null, false);
    }

    private function logoDataUri(): ?string
    {
        $path = public_path('images/ustp-logo.png');
        if (!is_file($path)) {
            return null;
        }
        return 'data:image/png;base64,' . base64_encode(file_get_contents($path));
    }

    private function slipNumber(): string
    {
        do {
            $number = 'RAS-' . now()->format('ymd') . '-' . Str::upper(Str::random(4));
        } while (PrintTransaction::where('slip_number', $number)->exists());

        return $number;
    }
}
