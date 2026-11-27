<?php

namespace App\Services;

use App\Exceptions\PublicApiException;
use App\Models\AuditEvent;
use App\Models\HoleScore;
use App\Models\Tournament;
use App\Models\TournamentScoringConfig;
use App\Models\User;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;

class TournamentConversionService
{
    public function preview(Tournament $event): array
    {
        throw_if($event->competition_format !== null, PublicApiException::class, 409, 'Ce tournoi est déjà une compétition APEX.');
        throw_if(in_array($event->status, [Tournament::STATUS_ARCHIVE, Tournament::STATUS_TERMINE, Tournament::STATUS_RESULTATS_PUBLIES], true)
            || $event->competition_results || $event->competition_groups || $event->competition_rules || $event->competition_state
            || $event->competitionEntries()->exists(),
            PublicApiException::class, 409, 'Ce tournoi est terminé, archivé ou contient déjà des données de compétition à préserver.');
        $config = TournamentScoringConfig::find($event->id);
        throw_if($config && ($config->frozen_at || (int) $config->golf_course_id !== (int) $event->golf_course_id
            || HoleScore::where('tournament_id', $event->id)->exists()),
            PublicApiException::class, 409, 'Le scoring existant est ouvert, contient des scores ou utilise un autre parcours. Conversion bloquée pour préserver l’historique.');

        $issues = $event->configurationIssues();
        if (! $event->golf_course_id || $event->golfCourse?->number_of_holes !== 18) {
            $issues['courseId'] = 'Sélectionnez un parcours actif de 18 trous lié au club.';
        }
        if (! trim((string) $event->name) || ! trim((string) $event->description) || mb_strlen($event->description) > 15000) {
            $issues['description'] = 'Renseignez le nom et une description de 15 000 caractères maximum.';
        }
        if (! is_numeric($event->entry_fee) || $event->entry_fee < 0 || $event->entry_fee > 99999999.99) {
            $issues['fee'] = 'Renseignez un tarif valide, y compris pour un tournoi gratuit.';
        }
        if ($event->max_participants < 1 || $event->max_participants > 1000
            || $event->confirmedRegistrations()->count() > $event->max_participants) {
            $issues['capacity'] = 'Vérifiez la capacité (1 à 1 000 places) et le nombre d’inscrits confirmés.';
        }
        if ($event->ends_at && $event->date && $event->ends_at->lte($event->date)) {
            $issues['endsAt'] = 'La date de fin doit être postérieure au début.';
        }

        return [
            'issues' => array_values($issues),
            'registrations' => $event->registrations()->count(),
            'needsEnd' => ! $event->ends_at,
            'start' => $event->date?->copy()->timezone(TournamentTimeZone::NAME)->format('Y-m-d\TH:i'),
        ];
    }

    public function convert(int $id, User $actor, array $data): array
    {
        RegistrationService::assertAdmin($actor);

        return DB::transaction(function () use ($id, $actor, $data) {
            $event = Tournament::lockForUpdate()->findOrFail($id);
            $preview = $this->preview($event);
            if ($preview['issues']) {
                throw ValidationException::withMessages(['tournament' => $preview['issues']]);
            }
            if (! $event->ends_at) {
                $end = empty($data['endsAt']) ? null : Carbon::createFromFormat('!Y-m-d\TH:i', $data['endsAt'], TournamentTimeZone::NAME);
                if (! $end || $end->format('Y-m-d\TH:i') !== $data['endsAt'] || $end->lte($event->date)) {
                    throw ValidationException::withMessages(['endsAt' => 'Indiquez une fin valide après le début du tournoi.']);
                }
                $event->ends_at = $end->utc();
            }

            $event->update([
                'competition_format' => 'STROKE_PLAY',
                'competition_state' => $event->status === Tournament::STATUS_BROUILLON ? 'DRAFT' : 'PUBLISHED',
                'competition_rules' => [
                    'approval' => false, 'waitlist' => false, 'official' => false, 'source' => null,
                    'conditions' => $data['conditions'],
                    'categories' => [
                        ['name' => 'FIRST_SERIES', 'min' => 0, 'max' => 9],
                        ['name' => 'SECOND_SERIES', 'min' => 9.1, 'max' => 18],
                    ],
                ],
            ]);

            // Keep the original rows and scorecard references intact. Only APEX entries are editable afterwards.
            $links = [];
            $event->registrations()->lockForUpdate()->eachById(function ($row) use ($event, &$links) {
                if (($row->user_id === null) === ($row->guest_id === null)
                    || ! RegistrationService::validHandicap($row->handicap_event)
                    || ! in_array($row->payment_status, [null, ...RegistrationPayments::STATUSES], true)) {
                    throw ValidationException::withMessages(['registration' => "Vérifiez l’identité, le handicap et le paiement de l’inscription n°{$row->id}."]);
                }
                $status = $row->status;
                if ($status === 'CONFIRMED' && in_array($row->payment_status, [RegistrationPayments::PENDING, RegistrationPayments::FAILED, RegistrationPayments::UNTRACKED], true)) {
                    $status = 'PENDING';
                }
                $entry = $event->competitionEntries()->make($row->only(['user_id', 'guest_id', 'payment_status', 'payment_amount', 'invited_at']) + [
                    'reference' => (string) Str::ulid(), 'status' => $status,
                    'handicap' => $row->handicap_event, 'category' => RegistrationService::category($row->handicap_event),
                ]);
                $entry->created_at = $row->created_at;
                $entry->save();
                $links[$row->id] = $entry->id;
            });
            if ($links) {
                $event->markRegistrationHistory();
            }
            AuditEvent::record($actor, 'competition.converted', $event, [
                'from' => 'LEGACY', 'to' => 'STROKE_PLAY', 'registrationEntries' => $links,
            ]);

            return ['id' => (string) $event->id, 'format' => $event->competition_format, 'registrations' => count($links)];
        }, 3);
    }
}
