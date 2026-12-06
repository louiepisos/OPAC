<?php
namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\User;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Hash;
use Illuminate\Validation\Rule;

// librarian only: students and other librarian accounts
class UserController extends Controller
{
    public function index(Request $request): JsonResponse
    {
        $q = User::withCount('printTransactions');
        if ($s = trim((string) $request->query('q'))) {
            $q->where(function ($w) use ($s) {
                $w->where('name', 'like', "%{$s}%")
                  ->orWhere('email', 'like', "%{$s}%")
                  ->orWhere('student_id', 'like', "%{$s}%")
                  ->orWhere('course', 'like', "%{$s}%");
            });
        }
        if ($role = $request->query('role')) {
            $q->where('role', $role);
        }

        return response()->json($q->orderBy('name')->paginate(min((int) $request->query('per_page', 25), 100)));
    }

    public function store(Request $request): JsonResponse
    {
        $data = $request->validate($this->rules());
        $data['password'] = Hash::make($data['password']);
        $data['email'] = strtolower(trim($data['email']));

        return response()->json(User::create($data), 201);
    }

    public function update(Request $request, int $id): JsonResponse
    {
        $user = User::findOrFail($id);
        $data = $request->validate($this->rules($user));

        if (!empty($data['password'])) {
            $data['password'] = Hash::make($data['password']);
        } else {
            unset($data['password']);
        }

        // never leave the library without a librarian
        if (($data['role'] ?? $user->role) !== 'admin' && $user->role === 'admin' && $this->adminCount() <= 1) {
            return response()->json(['message' => 'This is the only librarian account, so it has to stay a librarian.'], 422);
        }

        $user->update($data);

        // a reset password signs them out everywhere
        if (isset($data['password'])) {
            $user->tokens()->delete();
        }

        return response()->json($user->fresh());
    }

    public function destroy(Request $request, int $id): JsonResponse
    {
        $user = User::findOrFail($id);
        if ($user->id === $request->user()->id) {
            return response()->json(['message' => 'You cannot delete the account you are signed in with.'], 422);
        }
        if ($user->role === 'admin' && $this->adminCount() <= 1) {
            return response()->json(['message' => 'This is the only librarian account.'], 422);
        }

        $user->tokens()->delete();
        $user->delete();

        return response()->json(['message' => 'User deleted.']);
    }

    private function rules(?User $user = null): array
    {
        $id = optional($user)->id;

        return [
            'name'       => [$user ? 'sometimes' : 'required', 'string', 'max:255'],
            'email'      => [$user ? 'sometimes' : 'required', 'email', 'max:255', Rule::unique('users', 'email')->ignore($id)],
            'password'   => [$user ? 'nullable' : 'required', 'string', 'min:6', 'max:255'],
            'role'       => ['sometimes', 'in:student,admin'],
            'student_id' => ['nullable', 'string', 'max:100', Rule::unique('users', 'student_id')->ignore($id)],
            'course'     => ['nullable', 'string', 'max:255'],
            'year'       => ['nullable', 'string', 'max:50'],
        ];
    }

    private function adminCount(): int
    {
        return User::where('role', 'admin')->count();
    }
}
