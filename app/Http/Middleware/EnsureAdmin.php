<?php

namespace App\Http\Middleware;

use Closure;
use Illuminate\Http\Request;

// only the librarian (role admin) gets past this one
class EnsureAdmin
{
    public function handle(Request $request, Closure $next)
    {
        $user = $request->user();
        if (!$user || $user->role !== 'admin') {
            return response()->json(['message' => 'Only the librarian can do that.'], 403);
        }

        return $next($request);
    }
}
