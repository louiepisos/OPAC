<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Book;
use App\Models\BookRating;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

// star ratings and short reviews from students
class RatingController extends Controller
{
    // everyone can read the reviews of a book
    public function index(Request $request, int $bookId): JsonResponse
    {
        Book::findOrFail($bookId);
        $viewer = auth('sanctum')->user();
        $isAdmin = $viewer && $viewer->role === 'admin';

        $page = BookRating::with('user:id,name,course')
            ->where('book_id', $bookId)
            ->latest('updated_at')
            ->paginate(min((int) $request->query('per_page', 10), 50));

        $page->getCollection()->transform(fn ($r) => [
            'rating_id'  => $r->rating_id,
            'rating'     => $r->rating,
            'review'     => $r->review,
            // other students only see a first name and initial
            'name'       => $isAdmin ? optional($r->user)->name : $this->shortName(optional($r->user)->name),
            'course'     => optional($r->user)->course,
            'mine'       => $viewer && $viewer->id === $r->user_id,
            'updated_at' => optional($r->updated_at)->toIso8601String(),
        ]);

        return response()->json($page);
    }

    // a signed in student rates a book (again = changes their rating)
    public function upsert(Request $request, int $bookId): JsonResponse
    {
        Book::findOrFail($bookId);
        $data = $request->validate([
            'rating' => 'required|integer|min:1|max:5',
            'review' => 'nullable|string|max:500',
        ], [
            'rating.required' => 'Pick from 1 to 5 stars.',
        ]);

        BookRating::updateOrCreate(
            ['book_id' => $bookId, 'user_id' => $request->user()->id],
            ['rating' => $data['rating'], 'review' => trim((string) ($data['review'] ?? '')) ?: null]
        );

        return response()->json($this->summary($bookId, $request->user()->id));
    }

    public function destroyMine(Request $request, int $bookId): JsonResponse
    {
        BookRating::where('book_id', $bookId)->where('user_id', $request->user()->id)->delete();

        return response()->json($this->summary($bookId, $request->user()->id));
    }

    // librarian removes a rude or wrong review
    public function destroy(int $ratingId): JsonResponse
    {
        $rating = BookRating::findOrFail($ratingId);
        $bookId = $rating->book_id;
        $rating->delete();

        return response()->json($this->summary($bookId, null));
    }

    private function summary(int $bookId, ?int $userId): array
    {
        $mine = $userId ? BookRating::where('book_id', $bookId)->where('user_id', $userId)->first() : null;

        return [
            'book_id'            => $bookId,
            'ratings_count'      => BookRating::where('book_id', $bookId)->count(),
            'ratings_avg_rating' => round((float) BookRating::where('book_id', $bookId)->avg('rating'), 2),
            'my_rating'          => optional($mine)->rating,
            'my_review'          => optional($mine)->review,
        ];
    }

    private function shortName(?string $name): string
    {
        $parts = preg_split('/\s+/', trim((string) $name)) ?: [];
        if (!$parts || $parts[0] === '') {
            return 'Student';
        }
        if (count($parts) < 2) {
            return $parts[0];
        }
        // filipino surnames often start with a particle: "Dela Cruz", "De los Santos", "San Jose"
        $particles = ['de', 'dela', 'del', 'delos', 'los', 'las', 'la', 'san', 'santa', 'sta', 'sto', 'di', 'da', 'van', 'von', 'mc'];
        $surnameStart = count($parts) - 1;
        while ($surnameStart > 1 && in_array(mb_strtolower(rtrim($parts[$surnameStart - 1], '.')), $particles, true)) {
            $surnameStart--;
        }

        return $parts[0] . ' ' . mb_strtoupper(mb_substr($parts[$surnameStart], 0, 1)) . '.';
    }
}
