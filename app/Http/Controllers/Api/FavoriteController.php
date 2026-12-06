<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Book;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

// a student's own list of favorite books
class FavoriteController extends Controller
{
    public function index(Request $request): JsonResponse
    {
        $user = $request->user();
        $page = BookController::inventoryQuery($user)
            ->whereHas('favoritedBy', fn ($q) => $q->where('favorites.user_id', $user->id))
            ->orderBy('title')
            ->paginate(min((int) $request->query('per_page', 24), 100));

        return response()->json($page);
    }

    public function store(Request $request, int $bookId): JsonResponse
    {
        Book::findOrFail($bookId);
        $request->user()->favoriteBooks()->syncWithoutDetaching([$bookId]);

        return response()->json(['book_id' => $bookId, 'is_favorite' => true]);
    }

    public function destroy(Request $request, int $bookId): JsonResponse
    {
        $request->user()->favoriteBooks()->detach($bookId);

        return response()->json(['book_id' => $bookId, 'is_favorite' => false]);
    }
}
