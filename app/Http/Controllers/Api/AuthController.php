<?php
namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\User;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Hash;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

class AuthController extends Controller
{
    public function login(Request $request): JsonResponse
    {
        $request->validate([
            'email'    => 'required|string',
            'password' => 'required|string',
        ]);

        // students can sign in with their email or their student id
        $login = trim($request->email);
        $user = User::where('email', $login)->orWhere('student_id', $login)->first();
        if (!$user || !Hash::check($request->password, $user->password)) {
            return response()->json(['message' => 'Wrong email or password.'], 401);
        }

        return response()->json($this->session($user));
    }

    public function register(Request $request): JsonResponse
    {
        $data = $request->validate([
            'name'       => 'required|string|max:255',
            'email'      => 'required|email|max:255|unique:users,email',
            'password'   => 'required|string|min:6|max:255',
            'student_id' => 'nullable|string|max:100|unique:users,student_id',
            'course'     => 'nullable|string|max:255',
            'year'       => 'nullable|string|max:50',
        ]);

        $user = User::create([
            'name'       => trim($data['name']),
            'email'      => strtolower(trim($data['email'])),
            'password'   => Hash::make($data['password']),
            'role'       => 'student',
            'course'     => $data['course'] ?? null,
            'year'       => $data['year'] ?? null,
            'student_id' => $data['student_id'] ?? null,
        ]);

        return response()->json($this->session($user), 201);
    }

    public function me(Request $request): JsonResponse
    {
        return response()->json($this->publicUser($request->user()));
    }

    public function updateMe(Request $request): JsonResponse
    {
        $user = $request->user();
        $data = $request->validate([
            'name'       => 'sometimes|required|string|max:255',
            'email'      => ['sometimes', 'required', 'email', 'max:255', Rule::unique('users', 'email')->ignore($user->id)],
            'student_id' => ['nullable', 'string', 'max:100', Rule::unique('users', 'student_id')->ignore($user->id)],
            'course'     => 'nullable|string|max:255',
            'year'       => 'nullable|string|max:50',
        ]);

        $user->update($data);

        return response()->json($this->publicUser($user->fresh()));
    }

    public function changePassword(Request $request): JsonResponse
    {
        $request->validate([
            'current_password' => 'required|string',
            'password'         => 'required|string|min:6|max:255|confirmed',
        ]);

        $user = $request->user();
        if (!Hash::check($request->current_password, $user->password)) {
            throw ValidationException::withMessages(['current_password' => 'Your current password is not correct.']);
        }

        $user->update(['password' => Hash::make($request->password)]);

        return response()->json(['message' => 'Password changed.']);
    }

    public function logout(Request $request): JsonResponse
    {
        optional($request->user()->currentAccessToken())->delete();

        return response()->json(['message' => 'Signed out.']);
    }

    // a fresh token plus the user, this is what the screen keeps after sign in
    public static function session(User $user): array
    {
        return [
            'token' => $user->createToken('opac')->plainTextToken,
            'user'  => self::publicUser($user),
        ];
    }

    public static function publicUser(User $user): array
    {
        return [
            'id'         => $user->id,
            'role'       => $user->role ?: 'student',
            'name'       => $user->name,
            'email'      => $user->email,
            'course'     => $user->course,
            'year'       => $user->year,
            'student_id' => $user->student_id,
        ];
    }
}
