@php
    // reference assistance slip (FM-USTP-LIB-02) on a7 paper.
    // a7 is 74 x 105 mm. portrait or landscape comes from settings,
    // and the toolbar can flip it before printing.
    $book = $transaction->book;
    $authors = $book->authors->pluck('name')->implode('; ');
    $subjects = $book->subjects->pluck('subject_name')->take(3)->implode('; ');
    $callNumber = $book->call_number ?: ($book->isbn ? 'ISBN ' . $book->isbn : '');
    $location = optional($transaction->copy)->location ?: $book->shelf_location;
    $printedAt = $transaction->printed_at ?: now();
    $requester = $transaction->requester_name ?: optional($transaction->user)->name;
    $college = trim(implode(' - ', array_filter([$transaction->course, $transaction->year])));
    $material = $transaction->material_type ?: 'Book';
    $types = ['Book', 'Periodicals', 'Thesis/Dissertation', 'Others'];
    $campuses = $settings['campuses'];
    $isLandscape = $orientation === 'landscape';
@endphp
<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Slip {{ $transaction->slip_number }}</title>
<style id="page-size">@page { size: {{ $isLandscape ? '105mm 74mm' : '74mm 105mm' }}; margin: 0; } @media print { html, body { width: {{ $isLandscape ? '105mm' : '74mm' }}; height: {{ $isLandscape ? '74mm' : '105mm' }}; } }</style>
<style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    html, body { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
    body { font-family: Arial, Helvetica, sans-serif; color: #000; }

    /* ---------- the paper ---------- */
    .sheet {
        width: 74mm; height: 105mm;
        padding: 3.6mm 4mm 3.2mm;
        background: #fff;
        overflow: hidden;
        display: flex; flex-direction: column;
        position: relative;
    }
    .landscape .sheet { width: 105mm; height: 74mm; padding: 3.4mm 4mm 3mm; }

    .head { display: grid; grid-template-columns: 10.6mm 1fr; gap: 2mm; align-items: center; }
    .logo { width: 10.6mm; height: 13.4mm; object-fit: contain; display: block; }
    .logo-fallback { width: 10.6mm; height: 13.4mm; border: .2mm solid #1D1B52; color: #1D1B52; font: 700 6pt Arial; display: flex; align-items: center; justify-content: center; }
    .uni { font-size: 6.1pt; font-weight: 700; line-height: 1.13; text-transform: uppercase; letter-spacing: .02mm; }
    .uni small { display: block; font-size: 3.9pt; font-weight: 400; text-transform: none; letter-spacing: 0; margin-top: .7mm; line-height: 1.25; }
    .uni .campus { display: block; font-size: 4.6pt; font-weight: 700; margin-top: .5mm; color: #1D1B52; }

    .doc { width: 100%; border-collapse: collapse; margin-top: 1.6mm; table-layout: fixed; }
    .doc th, .doc td { border: .15mm solid #000; text-align: center; padding: .35mm .5mm; line-height: 1.1; }
    .doc th { background: #1D1B52; color: #fff; font-size: 3.9pt; font-weight: 700; }
    .doc td { font-size: 5pt; font-weight: 700; }

    h1 { font-size: 9.4pt; text-align: center; letter-spacing: .25mm; margin: 2mm 0 1.5mm; font-weight: 700; }

    .box { border: .2mm solid #000; padding: 2mm 2mm 2.3mm; }
    .ask { font-size: 5.5pt; line-height: 1.3; }
    .types { display: flex; flex-wrap: wrap; gap: .6mm 2.4mm; margin: .9mm 0 1.4mm; font-size: 5.5pt; }
    .type { display: inline-flex; align-items: center; gap: .9mm; white-space: nowrap; }
    .tick { width: 2.3mm; height: 2.3mm; border: .18mm solid #000; display: inline-block; position: relative; }
    .tick.on::after { content: ""; position: absolute; left: .7mm; top: .16mm; width: .62mm; height: 1.25mm; border: solid #000; border-width: 0 .32mm .32mm 0; transform: rotate(42deg); }

    .fields { display: grid; grid-template-columns: 1fr; row-gap: 1.75mm; }
    .field { display: grid; grid-template-columns: 17.2mm 1fr; align-items: end; min-width: 0; }
    .label { font-size: 5.1pt; font-weight: 700; text-transform: uppercase; white-space: nowrap; padding-bottom: .35mm; }
    .value { border-bottom: .15mm solid #000; font-size: 6.4pt; line-height: 1.22; min-height: 3.7mm; padding: 0 .4mm .3mm; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; min-width: 0; }
    .value.wrap { white-space: normal; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; }

    .signs { display: grid; grid-template-columns: 1fr 1fr; gap: 3.2mm; margin-top: 3.8mm; }
    .sign-title { font-size: 5pt; font-weight: 700; text-transform: uppercase; white-space: nowrap; }
    .sign-line { border-bottom: .15mm solid #000; height: 6.6mm; display: flex; align-items: flex-end; justify-content: center; font-size: 6pt; font-weight: 700; padding: 0 .4mm .3mm; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
    .sign-cap { font-size: 4.1pt; text-align: center; margin-top: .4mm; }
    .sign-extra { display: grid; grid-template-columns: auto 1fr; gap: .8mm; align-items: end; margin-top: 1mm; font-size: 4.6pt; }
    .sign-extra b { white-space: nowrap; }
    .sign-extra span { border-bottom: .15mm solid #000; text-align: center; font-size: 5.4pt; font-weight: 700; min-height: 2.6mm; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }

    .foot { margin-top: auto; padding-top: 1.2mm; display: flex; justify-content: space-between; gap: 2mm; font-size: 3.9pt; color: #222; border-top: .12mm dashed #777; }
    .foot b { font-family: Consolas, "Courier New", monospace; font-size: 4.6pt; letter-spacing: .1mm; color: #000; }

    /* landscape: header with the code table on the right, two column fields */
    .landscape .head { grid-template-columns: 10.6mm 1fr 33mm; gap: 2.2mm; }
    .landscape .doc { margin-top: 0; }
    .landscape .doc th { font-size: 3.6pt; }
    .landscape h1 { margin: 1.5mm 0 1.2mm; }
    .landscape .types { margin: .6mm 0 1.1mm; }
    .landscape .box { padding: 1.5mm 2mm 1.7mm; }
    .landscape .fields { grid-template-columns: 1.25fr 1fr; column-gap: 3mm; row-gap: .9mm; }
    .landscape .field.full { grid-column: 1 / -1; }
    .landscape .field { grid-template-columns: 17.2mm 1fr; }
    .landscape .value.wrap { -webkit-line-clamp: 1; white-space: nowrap; display: block; }
    .landscape .signs { gap: 8mm; margin-top: 1.7mm; }
    .landscape .sign-line { height: 5.2mm; }
    .landscape .foot { padding-top: .9mm; }
    .doc-side { display: none; }
    .landscape .doc-side { display: table; }
    .landscape .doc-below { display: none; }

    /* ---------- screen preview around the paper ---------- */
    @media screen {
        body { background: #E9E8F1; min-height: 100vh; display: flex; flex-direction: column; align-items: center; font-family: Arial, sans-serif; }
        .bar { position: sticky; top: 0; z-index: 2; width: 100%; display: flex; align-items: center; gap: 10px; padding: 10px 16px; background: #1D1B52; color: #fff; font: 13px "Segoe UI", Arial, sans-serif; box-shadow: 0 2px 12px rgba(0,0,0,.18); }
        .bar .info { flex: 1; min-width: 0; }
        .bar .info b { display: block; font-size: 14px; }
        .bar .info span { opacity: .75; font-size: 12px; }
        .bar button { font: 600 13px "Segoe UI", Arial, sans-serif; border-radius: 8px; padding: 8px 14px; cursor: pointer; border: 1px solid rgba(255,255,255,.35); background: transparent; color: #fff; }
        .bar button.primary { background: #FDB416; border-color: #FDB416; color: #1D1B52; }
        .bar .seg { display: inline-flex; border: 1px solid rgba(255,255,255,.35); border-radius: 8px; overflow: hidden; }
        .bar .seg button { border: 0; border-radius: 0; }
        .bar .seg button.on { background: rgba(255,255,255,.18); }
        .stage { flex: 1; display: flex; align-items: center; justify-content: center; padding: 28px; width: 100%; }
        .paper-frame { transform-origin: center; filter: drop-shadow(0 10px 28px rgba(29,27,82,.25)); }
        .size-note { font: 12px "Segoe UI", Arial, sans-serif; color: #4A4870; text-align: center; margin-top: 10px; }
        /* inside the settings preview frame: just the paper */
        .embedded .bar, .embedded .size-note { display: none; }
        .embedded .stage { padding: 10px; }
    }
    @media print {
        html, body { overflow: hidden; background: #fff; }
        .bar, .size-note { display: none !important; }
        .stage, .paper-frame { display: block !important; padding: 0 !important; margin: 0 !important; transform: none !important; filter: none !important; }
        .stage > div { margin: 0; padding: 0; }
        .sheet { break-inside: avoid; page-break-after: avoid; }
    }
</style>
</head>
<body class="{{ $isLandscape ? 'landscape' : 'portrait' }}" data-orientation="{{ $orientation }}" data-slip="{{ $transaction->slip_number }}">
    <div class="bar">
        <div class="info">
            <b>Reference Assistance Slip &middot; {{ $transaction->slip_number }}</b>
            <span>{{ $book->title }} &middot; A7 paper</span>
        </div>
        <div class="seg" role="group" aria-label="Paper direction">
            <button type="button" data-set="portrait">Portrait</button>
            <button type="button" data-set="landscape">Landscape</button>
        </div>
        <button type="button" class="primary" id="print-btn">Print slip</button>
        <button type="button" id="close-btn">Close</button>
    </div>

    <div class="stage">
        <div>
            <div class="paper-frame" id="frame">
                <main class="sheet">
                    <header class="head">
                        @if ($logo)
                            <img class="logo" src="{{ $logo }}" alt="USTP">
                        @else
                            <div class="logo-fallback">USTP</div>
                        @endif
                        <div class="uni">
                            University of Science and Technology<br>of Southern Philippines
                            <small>{{ $campuses }}</small>
                            @if ($settings['campus_name'])<span class="campus">{{ $settings['campus_name'] }}</span>@endif
                        </div>
                        <table class="doc doc-side">
                            <tr><th colspan="3">Document Code No.</th></tr>
                            <tr><td colspan="3">{{ $settings['form_code'] }}</td></tr>
                            <tr><th>Rev No.</th><th>Effective Date</th><th>Page No.</th></tr>
                            <tr><td>{{ $settings['form_revision'] }}</td><td>{{ $settings['form_effective'] }}</td><td>1 of 1</td></tr>
                        </table>
                    </header>

                    <table class="doc doc-below">
                        <tr><th style="width:36%">Document Code No.</th><th>Rev No.</th><th style="width:26%">Effective Date</th><th>Page No.</th></tr>
                        <tr><td>{{ $settings['form_code'] }}</td><td>{{ $settings['form_revision'] }}</td><td>{{ $settings['form_effective'] }}</td><td>1 of 1</td></tr>
                    </table>

                    <h1>REFERENCE ASSISTANCE SLIP</h1>

                    <section class="box">
                        <div class="ask">What type of library materials do you need? Please check:</div>
                        <div class="types">
                            @foreach ($types as $type)
                                <span class="type"><i class="tick {{ strcasecmp($material, $type) === 0 ? 'on' : '' }}"></i>{{ $type === 'Others' ? 'Others: ____' : $type }}</span>
                            @endforeach
                        </div>
                        <div class="fields">
                            <div class="field"><div class="label">Author:</div><div class="value">{{ $authors }}</div></div>
                            <div class="field"><div class="label">Call Number:</div><div class="value">{{ $callNumber }}</div></div>
                            <div class="field full"><div class="label">Title:</div><div class="value wrap">{{ $book->title }}{{ $book->subtitle ? ': ' . $book->subtitle : '' }}</div></div>
                            <div class="field"><div class="label">Subject/Topic:</div><div class="value">{{ $subjects }}</div></div>
                            <div class="field"><div class="label">Location:</div><div class="value">{{ $location }}</div></div>
                        </div>
                    </section>

                    <section class="signs">
                        <div>
                            <div class="sign-title">Library User</div>
                            <div class="sign-line">{{ $requester }}</div>
                            <div class="sign-cap">Signature Over Printed Name</div>
                            <div class="sign-extra"><b>College/Dept.:</b><span>{{ $college }}</span></div>
                        </div>
                        <div>
                            <div class="sign-title">Library Staff In-Charge</div>
                            <div class="sign-line"></div>
                            <div class="sign-cap">Signature Over Printed Name</div>
                            <div class="sign-extra"><b>Date:</b><span>{{ $printedAt->format('m.d.y') }}</span></div>
                        </div>
                    </section>

                    <footer class="foot">
                        <span>Slip No. <b>{{ $transaction->slip_number }}</b>@if ($transaction->student_id) &middot; ID {{ $transaction->student_id }}@endif</span>
                        <span>{{ $printedAt->format('M j, Y g:i A') }}</span>
                    </footer>
                </main>
            </div>
            <div class="size-note" id="size-note">Actual size on paper: 74 &times; 105 mm (A7)</div>
        </div>
    </div>

<script>
(function () {
    var body = document.body;
    var pageStyle = document.getElementById('page-size');
    var frame = document.getElementById('frame');
    var note = document.getElementById('size-note');
    var desktop = window.opacDesktop || null;
    if (window.self !== window.top) body.classList.add('embedded');

    function setOrientation(dir) {
        var land = dir === 'landscape';
        body.classList.toggle('landscape', land);
        body.classList.toggle('portrait', !land);
        body.dataset.orientation = dir;
        var w = land ? '105mm' : '74mm', h = land ? '74mm' : '105mm';
        pageStyle.textContent = '@page { size: ' + w + ' ' + h + '; margin: 0; } @media print { html, body { width: ' + w + '; height: ' + h + '; } }';
        note.textContent = 'Actual size on paper: ' + (land ? '105 × 74 mm (A7 landscape)' : '74 × 105 mm (A7 portrait)');
        document.querySelectorAll('[data-set]').forEach(function (b) { b.classList.toggle('on', b.dataset.set === dir); });
        fit();
    }

    // show the tiny paper big enough to read on screen
    function fit() {
        var land = body.classList.contains('landscape');
        var mm = 96 / 25.4;
        var w = (land ? 105 : 74) * mm, h = (land ? 74 : 105) * mm;
        var embedded = body.classList.contains('embedded');
        var scale = Math.max(embedded ? 0.3 : 1, Math.min((window.innerWidth - (embedded ? 24 : 80)) / w, (window.innerHeight - (embedded ? 24 : 150)) / h, 3.2));
        frame.style.transform = 'scale(' + scale.toFixed(3) + ')';
        frame.style.margin = ((h * (scale - 1)) / 2) + 'px ' + ((w * (scale - 1)) / 2) + 'px';
    }

    function doPrint() {
        if (desktop && desktop.printSlip) {
            desktop.printSlip({ url: location.pathname + location.search, orientation: body.dataset.orientation });
        } else {
            window.print();
        }
    }

    document.querySelectorAll('[data-set]').forEach(function (b) {
        b.addEventListener('click', function () { setOrientation(b.dataset.set); });
    });
    document.getElementById('print-btn').addEventListener('click', doPrint);
    document.getElementById('close-btn').addEventListener('click', function () { window.close(); });
    window.addEventListener('resize', fit);

    var hash = location.hash.replace('#', '').split(',');
    setOrientation(hash.indexOf('landscape') >= 0 ? 'landscape' : hash.indexOf('portrait') >= 0 ? 'portrait' : body.dataset.orientation);
    window.opacSetOrientation = setOrientation;
    if (hash.indexOf('print') >= 0) {
        window.addEventListener('load', function () { setTimeout(doPrint, 300); });
    }
})();
</script>
</body>
</html>
