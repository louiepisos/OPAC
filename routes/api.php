<?php
use App\Http\Controllers\Api\AuthorController;
use App\Http\Controllers\Api\AuthController;
use App\Http\Controllers\Api\BookController;
use App\Http\Controllers\Api\CopyController;
use App\Http\Controllers\Api\FavoriteController;
use App\Http\Controllers\Api\IsbnLookupController;
use App\Http\Controllers\Api\PrintSlipController;
use App\Http\Controllers\Api\PublisherController;
use App\Http\Controllers\Api\RatingController;
use App\Http\Controllers\Api\SeriesController;
use App\Http\Controllers\Api\SettingsController;
use App\Http\Controllers\Api\SetupController;
use App\Http\Controllers\Api\StatsController;
use App\Http\Controllers\Api\SubjectController;
use App\Http\Controllers\Api\UserController;
use Illuminate\Support\Facades\Route;

Route::prefix('v1')->group(function () {
    // open to everyone, the catalog is public in the library
    Route::get ('setup',         [SetupController::class, 'status']);
    Route::post('setup',         [SetupController::class, 'store']);
    Route::post('auth/login',    [AuthController::class, 'login']);
    Route::post('auth/register', [AuthController::class, 'register']);

    Route::get('books',           [BookController::class, 'index']);
    Route::get('books/{id}',      [BookController::class, 'show'])->whereNumber('id');
    Route::get('authors',         [AuthorController::class, 'index']);
    Route::get('authors/{id}',    [AuthorController::class, 'show'])->whereNumber('id');
    Route::get('subjects',        [SubjectController::class, 'index']);
    Route::get('series',          [SeriesController::class, 'index']);
    Route::get('publishers',      [PublisherController::class, 'index']);
    Route::get('books/{id}/ratings', [RatingController::class, 'index'])->whereNumber('id');

    // guests can print a slip too when the librarian allows it (checked inside)
    Route::post('books/{id}/print-slip', [PrintSlipController::class, 'store'])->whereNumber('id');

    // anyone signed in
    Route::middleware('auth:sanctum')->group(function () {
        Route::get ('auth/me',       [AuthController::class, 'me']);
        Route::put ('auth/me',       [AuthController::class, 'updateMe']);
        Route::post('auth/password', [AuthController::class, 'changePassword']);
        Route::post('auth/logout',   [AuthController::class, 'logout']);
        Route::get ('my/print-slips', [PrintSlipController::class, 'mine']);

        // students rate books and keep favorites
        Route::put   ('books/{id}/rating',   [RatingController::class, 'upsert'])->whereNumber('id');
        Route::delete('books/{id}/rating',   [RatingController::class, 'destroyMine'])->whereNumber('id');
        Route::get   ('my/favorites',        [FavoriteController::class, 'index']);
        Route::post  ('books/{id}/favorite', [FavoriteController::class, 'store'])->whereNumber('id');
        Route::delete('books/{id}/favorite', [FavoriteController::class, 'destroy'])->whereNumber('id');
    });

    // librarian only
    Route::middleware(['auth:sanctum', 'admin'])->group(function () {
        Route::get('stats', [StatsController::class, 'index']);
        Route::get('settings', [SettingsController::class, 'show']);
        Route::put('settings', [SettingsController::class, 'update']);

        Route::get('isbn/{isbn}', [IsbnLookupController::class, 'show']);
        Route::delete('ratings/{id}', [RatingController::class, 'destroy'])->whereNumber('id');

        Route::post  ('books',          [BookController::class, 'store']);
        Route::put   ('books/{id}',     [BookController::class, 'update'])->whereNumber('id');
        Route::delete('books/{id}',     [BookController::class, 'destroy'])->whereNumber('id');
        Route::post('books/{id}/manual-print-copy', [BookController::class, 'manualPrintCopy'])->whereNumber('id');
        Route::post('books/{id}/return-copy',       [BookController::class, 'returnCopy'])->whereNumber('id');

        Route::post  ('authors',      [AuthorController::class, 'store']);
        Route::put   ('authors/{id}', [AuthorController::class, 'update'])->whereNumber('id');
        Route::delete('authors/{id}', [AuthorController::class, 'destroy'])->whereNumber('id');

        Route::post  ('publishers',      [PublisherController::class, 'store']);
        Route::put   ('publishers/{id}', [PublisherController::class, 'update'])->whereNumber('id');
        Route::delete('publishers/{id}', [PublisherController::class, 'destroy'])->whereNumber('id');

        Route::post  ('subjects',      [SubjectController::class, 'store']);
        Route::delete('subjects/{id}', [SubjectController::class, 'destroy'])->whereNumber('id');
        Route::post  ('series',        [SeriesController::class, 'store']);
        Route::delete('series/{id}',   [SeriesController::class, 'destroy'])->whereNumber('id');

        Route::get   ('copies',      [CopyController::class, 'index']);
        Route::post  ('copies',      [CopyController::class, 'store']);
        Route::patch ('copies/{id}', [CopyController::class, 'update'])->whereNumber('id');
        Route::delete('copies/{id}', [CopyController::class, 'destroy'])->whereNumber('id');

        Route::get ('print-transactions',             [PrintSlipController::class, 'index']);
        Route::get ('print-transactions/export',      [PrintSlipController::class, 'export']);
        Route::post('print-transactions/{id}/return', [PrintSlipController::class, 'markReturned'])->whereNumber('id');

        Route::get   ('users',      [UserController::class, 'index']);
        Route::post  ('users',      [UserController::class, 'store']);
        Route::put   ('users/{id}', [UserController::class, 'update'])->whereNumber('id');
        Route::delete('users/{id}', [UserController::class, 'destroy'])->whereNumber('id');
    });
});
