<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Author;
use App\Models\Book;
use App\Models\BookRating;
use App\Models\Copy;
use App\Models\PrintTransaction;
use App\Models\User;
use Illuminate\Http\JsonResponse;
use Illuminate\Support\Carbon;

// numbers for the librarian dashboard
class StatsController extends Controller
{
    public function index(): JsonResponse
    {
        $today = Carbon::today();
        $from = $today->copy()->subDays(13);

        // slips per day for the last 14 days, empty days filled with 0
        $perDay = PrintTransaction::selectRaw('DATE(printed_at) as day, COUNT(*) as total')
            ->where('printed_at', '>=', $from)
            ->groupBy('day')
            ->pluck('total', 'day');
        $daily = [];
        for ($d = $from->copy(); $d->lte($today); $d->addDay()) {
            $key = $d->format('Y-m-d');
            $daily[] = ['day' => $key, 'total' => (int) ($perDay[$key] ?? 0)];
        }

        $topBooks = PrintTransaction::selectRaw('book_id, COUNT(*) as total')
            ->groupBy('book_id')
            ->orderByDesc('total')
            ->limit(5)
            ->with('book:book_id,title,isbn,cover_image_url')
            ->get()
            ->filter(fn ($row) => $row->book)
            ->map(fn ($row) => [
                'book_id' => $row->book_id,
                'title'   => $row->book->title,
                'total'   => (int) $row->total,
            ])->values();

        $byCourse = PrintTransaction::selectRaw("COALESCE(NULLIF(course, ''), 'Not given') as course_name, COUNT(*) as total")
            ->groupBy('course_name')
            ->orderByDesc('total')
            ->limit(6)
            ->get()
            ->map(fn ($row) => ['course' => $row->course_name, 'total' => (int) $row->total]);

        // books that have copies but none left on the shelf
        $outOfCopies = Book::withCount('copies as total_copies_count')
            ->has('copies')
            ->whereDoesntHave('copies', fn ($q) => $q->where('status', 'Available'))
            ->orderBy('title')
            ->limit(6)
            ->get(['book_id', 'title'])
            ->map(fn ($book) => ['book_id' => $book->book_id, 'title' => $book->title, 'total' => $book->total_copies_count]);

        // best rated books (at least one rating)
        $topRated = Book::withCount('ratings')
            ->withAvg('ratings', 'rating')
            ->has('ratings')
            ->orderByDesc('ratings_avg_rating')
            ->orderByDesc('ratings_count')
            ->limit(5)
            ->get(['book_id', 'title'])
            ->map(fn ($b) => ['book_id' => $b->book_id, 'title' => $b->title, 'avg' => round((float) $b->ratings_avg_rating, 1), 'count' => $b->ratings_count]);

        $recent = PrintTransaction::with('book:book_id,title')
            ->latest('printed_at')
            ->latest('print_transaction_id')
            ->limit(6)
            ->get()
            ->map(fn ($slip) => [
                'id'         => $slip->print_transaction_id,
                'slip'       => $slip->slip_number,
                'title'      => optional($slip->book)->title,
                'requester'  => $slip->requester_name,
                'course'     => $slip->course,
                'printed_at' => optional($slip->printed_at)->toIso8601String(),
                'returned'   => (bool) $slip->returned_at,
            ]);

        return response()->json([
            'total_books'      => Book::count(),
            'total_authors'    => Author::count(),
            'total_students'   => User::where('role', '!=', 'admin')->count(),
            'total_copies'     => Copy::count(),
            'available_copies' => Copy::where('status', 'Available')->count(),
            'out_copies'       => Copy::where('status', 'Checked Out')->count(),
            'print_slips'      => PrintTransaction::count(),
            'slips_today'      => PrintTransaction::where('printed_at', '>=', $today)->count(),
            'slips_month'      => PrintTransaction::where('printed_at', '>=', $today->copy()->startOfMonth())->count(),
            'open_slips'       => PrintTransaction::whereNull('returned_at')->whereNotNull('copy_id')->count(),
            'daily'            => $daily,
            'top_books'        => $topBooks,
            'top_rated'        => $topRated,
            'total_ratings'    => BookRating::count(),
            'by_course'        => $byCourse,
            'out_of_copies'    => $outOfCopies,
            'recent'           => $recent,
            'formats'          => Book::selectRaw('format, count(*) as count')->groupBy('format')->pluck('count', 'format'),
        ]);
    }
}
