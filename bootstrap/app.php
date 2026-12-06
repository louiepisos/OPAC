<?php

/*
|--------------------------------------------------------------------------
| Create The Application
|--------------------------------------------------------------------------
|
| The first thing we will do is create a new Laravel application instance
| which serves as the "glue" for all the components of Laravel, and is
| the IoC container for the system binding all of the various parts.
|
*/

$app = new Illuminate\Foundation\Application(
    $_ENV['APP_BASE_PATH'] ?? dirname(__DIR__)
);

/*
|--------------------------------------------------------------------------
| Bind Important Interfaces
|--------------------------------------------------------------------------
|
| Next, we need to bind some important interfaces into the container so
| we will be able to resolve them when needed. The kernels serve the
| incoming requests to this application from both the web and CLI.
|
*/

$app->singleton(
    Illuminate\Contracts\Http\Kernel::class,
    App\Http\Kernel::class
);

$app->singleton(
    Illuminate\Contracts\Console\Kernel::class,
    App\Console\Kernel::class
);

$app->singleton(
    Illuminate\Contracts\Debug\ExceptionHandler::class,
    App\Exceptions\Handler::class
);

/*
|--------------------------------------------------------------------------
| Return The Application
|--------------------------------------------------------------------------
|
| This script returns the application instance. The instance is given to
| the calling script so we can separate the building of the instances
| from the actual running of the application and sending responses.
|
*/

// the installed desktop app keeps its writable files (logs, cache,
// sessions) in the user's appdata folder, not in program files
if ($storage = $_SERVER['OPAC_STORAGE_PATH'] ?? $_ENV['OPAC_STORAGE_PATH'] ?? getenv('OPAC_STORAGE_PATH')) {
    $app->useStoragePath($storage);
}

// laravel 8 only treats paths starting with a slash as absolute cache
// paths, so teach it windows drive letters too (C:\...)
if (PHP_OS_FAMILY === 'Windows') {
    foreach (range('A', 'Z') as $drive) {
        $app->addAbsoluteCachePathPrefix($drive . ':');
        $app->addAbsoluteCachePathPrefix(strtolower($drive) . ':');
    }
}

return $app;
