@php
    // vite assets: use the dev server when `npm run dev` is running (public/hot),
    // otherwise the built files listed in public/build/manifest.json
    $hotFile = public_path('hot');
    $devServer = is_file($hotFile) ? rtrim(trim(file_get_contents($hotFile)), '/') : null;
    $entry = null;
    if (!$devServer) {
        $manifestPath = public_path('build/manifest.json');
        $manifest = is_file($manifestPath) ? json_decode(file_get_contents($manifestPath), true) : [];
        $entry = $manifest['resources/js/app.jsx'] ?? null;
    }
@endphp
<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8"/>
  <meta name="viewport" content="width=device-width,initial-scale=1"/>
  <meta name="theme-color" content="#1D1B52"/>
  <title>{{ config('app.name') }}</title>
  <link rel="icon" type="image/png" href="/images/favicon-64.png"/>
  @if ($devServer)
    <script type="module">
      import RefreshRuntime from '{{ $devServer }}/@react-refresh'
      RefreshRuntime.injectIntoGlobalHook(window)
      window.$RefreshReg$ = () => {}
      window.$RefreshSig$ = () => (type) => type
      window.__vite_plugin_react_preamble_installed__ = true
    </script>
    <script type="module" src="{{ $devServer }}/@vite/client"></script>
    <script type="module" src="{{ $devServer }}/resources/js/app.jsx"></script>
  @elseif ($entry)
    @foreach ($entry['css'] ?? [] as $css)
      <link rel="stylesheet" href="/build/{{ $css }}"/>
    @endforeach
    <script type="module" src="/build/{{ $entry['file'] }}"></script>
  @endif
</head>
<body>
  <div id="app"></div>
  @if (!$devServer && !$entry)
    <p style="font:15px system-ui;padding:40px;color:#1D1B52">The screens are not built yet. Run <code>npm run build</code> in the OPAC folder.</p>
  @endif
</body>
</html>
