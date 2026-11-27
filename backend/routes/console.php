<?php

use Illuminate\Foundation\Inspiring;
use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\Schedule;

Artisan::command('inspire', function () {
    $this->comment(Inspiring::quote());
})->purpose('Display an inspiring quote');

Artisan::command('apex:legacy-managers', function () {
    $accounts = \App\Models\User::query()
        ->select(['id', 'status'])
        ->whereIn(\Illuminate\Support\Facades\DB::raw("REPLACE(REPLACE(UPPER(TRIM(role)), ' ', '_'), '-', '_')"), ['MANAGER', 'ROLE_MANAGER'])
        ->withCount('managedClub')
        ->orderBy('id')
        ->get();
    $this->table(['Identifiant', 'Statut', 'Clubs associés'], $accounts->map(fn ($user) => [
        $user->id, $user->status, $user->managed_club_count,
    ]));
    $this->info($accounts->count().' compte(s) à examiner.');
})->purpose('Inventorier les anciens comptes gestionnaires avant décision');

Schedule::call(fn () => app(\App\Services\RegistrationEmails::class)->retryPending())
    ->name('registration-email-recovery')->everyMinute()->withoutOverlapping();

Schedule::call(fn () => app(\App\Services\TournamentHandicapFreeze::class)->closeDueTournaments())
    ->name('tournament-handicap-freeze')->everyMinute()->withoutOverlapping();
