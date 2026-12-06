<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Setting;
use App\Models\User;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Hash;

// first launch on a new library pc: there is no librarian account yet,
// so the screen asks for one instead of shipping a default password
class SetupController extends Controller
{
    public function status(): JsonResponse
    {
        $settings = Setting::allValues();

        return response()->json([
            'needs_setup' => !User::where('role', 'admin')->exists(),
            'settings'    => array_intersect_key($settings, array_flip(Setting::PUBLIC_KEYS)),
        ]);
    }

    public function store(Request $request): JsonResponse
    {
        if (User::where('role', 'admin')->exists()) {
            return response()->json(['message' => 'This library is already set up. Sign in instead.'], 409);
        }

        $data = $request->validate([
            'name'         => 'required|string|max:255',
            'email'        => 'required|email|max:255|unique:users,email',
            'password'     => 'required|string|min:8|max:255|confirmed',
            'library_name' => 'nullable|string|max:255',
            'campus_name'  => 'nullable|string|max:255',
        ]);

        $admin = User::create([
            'name'     => trim($data['name']),
            'email'    => strtolower(trim($data['email'])),
            'password' => Hash::make($data['password']),
            'role'     => 'admin',
        ]);

        Setting::putMany(array_filter([
            'library_name' => $data['library_name'] ?? null,
            'campus_name'  => $data['campus_name'] ?? null,
        ], fn ($value) => filled($value)));

        return response()->json(AuthController::session($admin), 201);
    }
}
