<?php

namespace App\Services;

use App\Models\CompetitionEntry;
use App\Models\Tournament;
use App\Models\TournamentRegistration;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Support\Facades\DB;

class TournamentHandicapFreeze
{
    public function closeDueTournaments(?Builder $events = null): void
    {
        ($events ?? Tournament::query())->whereNull('handicaps_frozen_at')->where(fn (Builder $query) => $this->whereDue($query))
            ->eachById($this->freezeIfDue(...));
    }

    public function freezeIfDue(Tournament $candidate): void
    {
        if ($candidate->handicaps_frozen_at !== null || ! $candidate->registrationHasClosed()) {
            return;
        }

        DB::transaction(function () use ($candidate) {
            $event = Tournament::whereKey($candidate->id)->lockForUpdate()->first();
            if ($event?->registrationHasClosed()) {
                $this->freeze($event);
            }
        }, 3);
    }

    /**
     * Called inside the profile transaction, before locking or saving the participant.
     * Tournament writes use the same lock order, so a pending close sees the old profile.
     */
    public function beforeProfileChange(string $column, int|string $id): void
    {
        $identity = fn (Builder $query) => $query->where($column, $id);
        Tournament::whereNull('handicaps_frozen_at')
            ->whereIn('status', [Tournament::STATUS_INSCRIPTIONS_OUVERTES, Tournament::STATUS_INSCRIPTIONS_FERMEES])
            ->where(fn (Builder $query) => $query->whereHas('activeRegistrations', $identity)
                ->orWhereHas('competitionEntries', fn (Builder $entries) => $identity($entries)->whereIn('status', ['CONFIRMED', 'PENDING', 'WAITLISTED'])))
            ->orderBy('id')->lockForUpdate()->get()
            ->each(function (Tournament $event) {
                if ($event->registrationHasClosed()) {
                    $this->freeze($event);
                }
            });
    }

    /**
     * The caller holds the tournament lock. Only active entries are refreshed.
     */
    public function freeze(Tournament $event): void
    {
        if ($event->handicaps_frozen_at !== null) {
            return;
        }

        if ($event->competition_format === null) {
            $event->activeRegistrations()->with(['user', 'guest'])->eachById(function (TournamentRegistration $entry) {
                $handicap = ($entry->user ?? $entry->guest)?->getRawOriginal('current_handicap');
                if (RegistrationService::validHandicap($handicap)) {
                    $entry->update(['handicap_event' => $handicap, 'category' => RegistrationService::category($handicap)]);
                }
            });
        } else {
            $event->competitionEntries()->whereIn('status', ['CONFIRMED', 'PENDING', 'WAITLISTED'])
                ->with(['user', 'guest'])->eachById(function (CompetitionEntry $entry) use ($event) {
                    $handicap = $entry->participant()?->getRawOriginal('current_handicap');
                    $category = $handicap === null ? null : $this->competitionCategory($event, (float) $handicap);
                    if ($category !== null) {
                        $entry->update(['handicap' => $handicap, 'category' => $category]);
                    }
                });
        }

        $event->forceFill(['handicaps_frozen_at' => now()])->save();
    }

    public function competitionCategory(Tournament $event, float $handicap): ?string
    {
        $range = collect($event->competition_rules['categories'])
            ->first(fn ($range) => $handicap >= $range['min'] && $handicap <= $range['max']);

        return $range['name'] ?? null;
    }

    private function whereDue(Builder $query): void
    {
        $query->where('status', Tournament::STATUS_INSCRIPTIONS_FERMEES)
            ->orWhere(fn (Builder $open) => $open->where('status', Tournament::STATUS_INSCRIPTIONS_OUVERTES)
                ->where('registration_closes_at', '<=', now()));
    }
}
