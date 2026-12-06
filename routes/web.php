<?php
use App\Http\Controllers\Api\PrintSlipController;
use Illuminate\Support\Facades\Route;

// the a7 slip page, it only opens from the signed link the api hands out
Route::get('/print-slips/{id}', [PrintSlipController::class, 'show'])
    ->whereNumber('id')
    ->middleware('signed:relative')
    ->name('print-slip');

Route::get('/{any}', function () {
    return view('app');
})->where('any', '^(?!api/).*$');
