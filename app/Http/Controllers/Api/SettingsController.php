<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Setting;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class SettingsController extends Controller
{
    public function show(Request $request): JsonResponse
    {
        return response()->json(Setting::allValues());
    }

    public function update(Request $request): JsonResponse
    {
        $data = $request->validate([
            'library_name'      => 'sometimes|nullable|string|max:255',
            'university_name'   => 'sometimes|nullable|string|max:255',
            'campus_name'       => 'sometimes|nullable|string|max:255',
            'campuses'          => 'sometimes|nullable|string|max:500',
            'form_code'         => 'sometimes|nullable|string|max:60',
            'form_revision'     => 'sometimes|nullable|string|max:20',
            'form_effective'    => 'sometimes|nullable|string|max:30',
            'slip_orientation'  => 'sometimes|in:portrait,landscape',
            'allow_guest_slips' => 'sometimes|boolean',
            'courses'           => 'sometimes|nullable|string|max:1000',
            'google_books_key'  => 'sometimes|nullable|string|max:120',
        ]);

        Setting::putMany(array_map(fn ($value) => $value ?? '', $data));

        return response()->json(Setting::allValues());
    }
}
