<?php

namespace App\Http\Middleware;

use Illuminate\Auth\Middleware\Authenticate as Middleware;

class Authenticate extends Middleware
{
    // this app only logs in with api tokens, so never redirect anywhere,
    // just answer 401 and the screen shows the sign in page again
    protected function redirectTo($request)
    {
        return null;
    }
}
