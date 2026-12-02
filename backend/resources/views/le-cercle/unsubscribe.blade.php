<!doctype html>
<html lang="fr">
<head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <meta name="color-scheme" content="light dark">
    <title>Désabonnement du Cercle | TeeTime</title>
    <style>
        :root { color-scheme: light dark; --surface: #fff; --text: #172e24; --background: #fafaf8; --accent: #c9a84c; }
        @media (prefers-color-scheme: dark) {
            :root { --surface: #1a2420; --text: #f0f0f0; --background: #0f1410; }
        }
        * { box-sizing: border-box; }
        body { margin: 0; padding: 1.25rem; min-height: 100vh; display: grid; place-items: center; background: var(--background); color: var(--text); font: 1rem/1.6 Geist, system-ui, sans-serif; }
        main { width: min(100%, 34rem); padding: clamp(1.25rem, 5vw, 3rem); background: var(--surface); border: 1px solid var(--accent); border-radius: 1rem; }
        h1 { margin: 0; font: 600 clamp(1.7rem, 5vw, 2.3rem)/1.2 "Playfair Display", Georgia, serif; }
        p { margin: 1rem 0 0; }
        button { margin-top: 1.5rem; min-height: 2.75rem; padding: .65rem 1rem; border: 0; border-radius: .5rem; background: #20513b; color: #fff; font: inherit; font-weight: 600; cursor: pointer; }
        button:focus-visible { outline: 3px solid var(--accent); outline-offset: 3px; }
    </style>
</head>
<body>
<main>
    @if ($state === 'confirm')
        <h1>Quitter Le Cercle</h1>
        <p>Les prochaines annonces du Cercle ne seront plus envoyées à votre compte.</p>
        <form method="post" action="{{ request()->fullUrl() }}">
            @csrf
            <button type="submit">Confirmer le désabonnement</button>
        </form>
    @elseif ($state === 'success')
        <h1>Désabonnement confirmé</h1>
        <p>Votre compte a été retiré de la liste des abonnés du Cercle.</p>
    @else
        <h1>Lien de désabonnement indisponible</h1>
        <p>Utilisez le lien du dernier e-mail reçu pour gérer votre abonnement actuel.</p>
    @endif
</main>
</body>
</html>
