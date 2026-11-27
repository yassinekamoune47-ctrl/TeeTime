Bonjour {!! $playerName !!},

{!! $explanation !!}

Tournoi : {!! $tournamentName !!}
@if ($tournamentDate !== null)
Date du tournoi : {{ $tournamentDate }} (heure de Casablanca)
@endif
Statut de l’inscription : {{ $status }}

L’équipe APEX Network
