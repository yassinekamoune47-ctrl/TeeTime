<?php

namespace App\Models;

use App\Exceptions\PublicApiException;
use App\Services\RegistrationPayments;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

class Tournament extends Model
{
    public const COMPETITION_FORMATS = ['STROKE_PLAY', 'MATCH_PLAY', 'STABLEFORD', 'SCRAMBLE'];

    public const STATUS_BROUILLON = 'BROUILLON';

    public const STATUS_A_VENIR = 'A_VENIR';

    public const STATUS_INSCRIPTIONS_OUVERTES = 'INSCRIPTIONS_OUVERTES';

    public const STATUS_INSCRIPTIONS_FERMEES = 'INSCRIPTIONS_FERMEES';

    public const STATUS_AVANT_TOURNOI = 'AVANT_TOURNOI';

    public const STATUS_EN_DIRECT = 'EN_DIRECT';

    public const STATUS_TERMINE = 'TERMINE';

    public const STATUS_RESULTATS_PUBLIES = 'RESULTATS_PUBLIES';

    public const STATUS_ARCHIVE = 'ARCHIVE';

    public const ARCHIVED_MESSAGE = 'Ce tournoi est archivé. Ses informations et ses inscriptions sont en lecture seule.';

    public function assertNotArchived(): void
    {
        throw_if($this->status === self::STATUS_ARCHIVE, PublicApiException::class, 409, self::ARCHIVED_MESSAGE);
    }

    /**
     * Statuses hidden from every player-facing surface.
     */
    public const PRIVATE_STATUSES = [
        self::STATUS_BROUILLON,
    ];

    /**
     * Allowed lifecycle transitions. Reopening is also subject to the deadline.
     */
    public const TRANSITIONS = [
        self::STATUS_BROUILLON => [
            self::STATUS_A_VENIR,
            self::STATUS_INSCRIPTIONS_OUVERTES,
            self::STATUS_ARCHIVE,
        ],
        self::STATUS_A_VENIR => [
            self::STATUS_INSCRIPTIONS_OUVERTES,
            self::STATUS_ARCHIVE,
        ],
        self::STATUS_INSCRIPTIONS_OUVERTES => [
            self::STATUS_INSCRIPTIONS_FERMEES,
            self::STATUS_ARCHIVE,
        ],
        self::STATUS_INSCRIPTIONS_FERMEES => [
            self::STATUS_INSCRIPTIONS_OUVERTES,
            self::STATUS_TERMINE,
            self::STATUS_AVANT_TOURNOI,
            self::STATUS_ARCHIVE,
        ],
        self::STATUS_AVANT_TOURNOI => [
            self::STATUS_EN_DIRECT,
            self::STATUS_ARCHIVE,
        ],
        self::STATUS_EN_DIRECT => [
            self::STATUS_TERMINE,
            self::STATUS_ARCHIVE,
        ],
        self::STATUS_TERMINE => [
            self::STATUS_RESULTATS_PUBLIES,
            self::STATUS_ARCHIVE,
        ],
        self::STATUS_RESULTATS_PUBLIES => [
            self::STATUS_ARCHIVE,
        ],
        self::STATUS_ARCHIVE => [],
    ];

    protected $fillable = [
        'club_id',
        'name',
        'description',
        'date',
        'location',
        'status',
        'image_url',
        'entry_fee',
        'max_participants',
        'current_participants',
        'course_name',
        'registration_opens_at',
        'registration_closes_at',
        'golf_course_id', 'competition_format', 'competition_private', 'competition_invitation_hash',
        'ends_at', 'competition_state', 'competition_rules', 'competition_groups', 'competition_results',
    ];

    protected $hidden = ['competition_invitation_hash'];

    protected function casts(): array
    {
        return [
            'date' => 'datetime',
            'registration_opens_at' => 'datetime',
            'registration_closes_at' => 'datetime',
            'handicaps_frozen_at' => 'datetime',
            'entry_fee' => 'decimal:2',
            'max_participants' => 'integer',
            'current_participants' => 'integer',
            'ends_at' => 'datetime',
            'competition_private' => 'boolean',
            'competition_rules' => 'array',
            'competition_groups' => 'array',
            'competition_results' => 'array',
        ];
    }

    public static function statuses(): array
    {
        return array_keys(self::TRANSITIONS);
    }

    public static function nextStatuses(string $status): array
    {
        return self::TRANSITIONS[$status] ?? [];
    }

    public static function canTransition(string $from, string $to): bool
    {
        return in_array($to, self::nextStatuses($from), true);
    }

    public function club(): BelongsTo
    {
        return $this->belongsTo(Club::class);
    }

    public function golfCourse(): BelongsTo
    {
        return $this->belongsTo(GolfCourse::class);
    }

    public function registrations(): HasMany
    {
        return $this->hasMany(TournamentRegistration::class);
    }

    public function confirmedRegistrations(): HasMany
    {
        $registrations = $this->registrations()->where('status', 'CONFIRMED');
        RegistrationPayments::settled($registrations->getQuery());

        return $registrations;
    }

    public function activeRegistrations(): HasMany
    {
        return $this->registrations()->whereNotNull('active_key');
    }

    public function competitionEntries(): HasMany
    {
        return $this->hasMany(CompetitionEntry::class);
    }

    public function markRegistrationHistory(): void
    {
        if (! $this->has_registration_history) {
            $this->forceFill(['has_registration_history' => true])->save();
        }
    }

    public function scopeLegacy(Builder $query): Builder
    {
        return $query->whereNull('competition_format');
    }

    public function scopePublicCatalog(Builder $query): Builder
    {
        return $query->whereNotIn('status', self::PRIVATE_STATUSES)->where('competition_private', false);
    }

    public function scopeCatalogView(Builder $query, ?string $view): void
    {
        if ($view === null) {
            return;
        }

        $now = now();
        $finished = [self::STATUS_TERMINE, self::STATUS_RESULTATS_PUBLIES, self::STATUS_ARCHIVE];
        $query->where(fn (Builder $published) => $published->whereNull('competition_format')
            ->orWhere('competition_state', 'PUBLISHED'));

        if ($view === 'open') {
            $query->where('status', self::STATUS_INSCRIPTIONS_OUVERTES)
                ->where('date', '>', $now)
                ->where(fn (Builder $venue) => $venue
                    ->where(fn (Builder $legacy) => $legacy->whereNull('golf_course_id')->whereRaw("TRIM(course_name) <> ''"))
                    ->orWhere(fn (Builder $linked) => $linked
                        ->whereHas('club', fn (Builder $club) => $club->where('status', 'ACTIVE'))
                        ->whereHas('golfCourse', fn (Builder $course) => $course->where('is_active', true)
                            ->whereColumn('golf_courses.club_id', 'tournaments.club_id'))))
                ->where('registration_opens_at', '<=', $now)
                ->where('registration_closes_at', '>', $now)
                ->whereColumn('registration_closes_at', '<=', 'date')
                ->where(fn (Builder $capacity) => $capacity
                    ->where(fn (Builder $legacy) => $legacy->legacy()
                        ->where(fn (Builder $places) => $places->whereNull('max_participants')
                            ->orWhere('max_participants', '>', RegistrationPayments::settled(TournamentRegistration::query()
                                ->selectRaw('COUNT(*)')->whereColumn('registrations.tournament_id', 'tournaments.id')->where('status', 'CONFIRMED')))))
                    ->orWhere(fn (Builder $managed) => $managed->whereNotNull('competition_format')
                        ->whereRaw('max_participants > (SELECT COUNT(*) FROM competition_entries WHERE tournament_id = tournaments.id AND status = ?)', ['CONFIRMED'])));
        } elseif ($view === 'upcoming') {
            $query->where('date', '>', $now)->whereNotIn('status', [...$finished, self::STATUS_EN_DIRECT]);
        } elseif ($view === 'live') {
            $query->where('date', '<=', $now)->whereNotIn('status', $finished)
                ->where(fn (Builder $end) => $end->where('ends_at', '>', $now)
                    ->orWhere(fn (Builder $legacy) => $legacy->whereNull('ends_at')->where('status', self::STATUS_EN_DIRECT)));
        } elseif ($view === 'finished') {
            $query->where(fn (Builder $end) => $end->where('ends_at', '<=', $now)
                ->orWhere(fn (Builder $legacy) => $legacy->whereNull('ends_at')
                    ->where(fn (Builder $state) => $state->whereIn('status', $finished)
                        ->orWhere(fn (Builder $past) => $past->where('date', '<=', $now)->where('status', '!=', self::STATUS_EN_DIRECT)))));
        }
    }

    public function catalogStatus(): string
    {
        $now = now();
        if ($this->ends_at?->lte($now) && ! in_array($this->status, [self::STATUS_RESULTATS_PUBLIES, self::STATUS_ARCHIVE], true)) {
            return self::STATUS_TERMINE;
        }
        if ($this->date?->lte($now) && ! in_array($this->status, [self::STATUS_TERMINE, self::STATUS_RESULTATS_PUBLIES, self::STATUS_ARCHIVE], true)) {
            return $this->ends_at || $this->status === self::STATUS_EN_DIRECT ? self::STATUS_EN_DIRECT : self::STATUS_TERMINE;
        }
        if ($this->status === self::STATUS_INSCRIPTIONS_OUVERTES && $this->windowBlockReason() !== null) {
            return $this->registration_closes_at?->lte($now) ? self::STATUS_INSCRIPTIONS_FERMEES : self::STATUS_A_VENIR;
        }

        return $this->status;
    }

    public function competitionWindowOpen(): bool
    {
        return $this->competition_state === 'PUBLISHED' && $this->windowBlockReason() === null;
    }

    public function competitionVenueAvailable(): bool
    {
        return $this->club?->status === 'ACTIVE'
            && GolfCourse::whereKey($this->golf_course_id)->where('club_id', $this->club_id)->where('is_active', true)->exists();
    }

    public function competitionDto(?User $viewer = null, bool $details = false): array
    {
        $count = (int) ($this->confirmed_competition_entries_count ?? $this->competitionEntries()->where('status', 'CONFIRMED')->count());
        $remaining = max(0, $this->max_participants - $count);
        $entry = $details && $viewer ? $this->competitionEntries()->with(['user', 'tournament'])
            ->where('user_id', $viewer->id)->latest('id')->first() : null;
        $entryStatus = $entry?->status ?? $this->viewer_competition_entry_status;
        $rules = $this->competition_rules;
        $canWait = $rules['waitlist'] && $remaining === 0;
        $windowOpen = $this->competitionWindowOpen();
        $activePlayer = $viewer?->normalizedRole() === User::ROLE_PLAYER && $viewer->status === 'ACTIVE';
        $venueAvailable = ! $activePlayer || ! $windowOpen || $this->competitionVenueAvailable();
        $canRegister = $windowOpen && $venueAvailable && ($remaining > 0 || $canWait)
            && in_array($entryStatus, [null, 'CANCELLED'], true) && $activePlayer;

        return [
            'id' => (string) $this->id,
            'name' => $this->name,
            'description' => $this->description ?? '',
            'date' => $this->date?->toISOString(),
            'endsAt' => $this->ends_at?->toISOString(),
            'location' => $this->location,
            'clubName' => $this->club?->name,
            'courseName' => $this->course_name,
            'status' => $this->status,
            'catalogStatus' => $this->catalogStatus(),
            'format' => $this->competition_format,
            'competitionState' => $this->competition_state,
            'imageUrl' => $this->image_url,
            'entryFee' => (float) $this->entry_fee,
            'maxParticipants' => $this->max_participants,
            'registrationOpensAt' => $this->registration_opens_at?->toISOString(),
            'registrationClosesAt' => $this->registration_closes_at?->toISOString(),
            'localSchedule' => $this->localSchedule(),
            'registeredCount' => $count,
            'remainingPlaces' => $remaining,
            'registrationOpen' => $windowOpen,
            'isRegistered' => $entryStatus === 'CONFIRMED',
            'canRegister' => $canRegister,
            'registrationBlockReason' => match (true) {
                ! $windowOpen => $this->windowBlockReason() ?? 'Les inscriptions sont fermées.',
                ! $venueAvailable => 'Le parcours du tournoi est indisponible.',
                $remaining === 0 && ! $canWait => 'Le tournoi est complet.',
                default => null,
            },
            'configurationIncomplete' => false,
            'nextStatuses' => [],
            'rules' => $rules,
            'entry' => $canRegister && $entryStatus === 'CANCELLED' ? null : $entry?->toEntryDto(),
            'groups' => $details && $this->competition_state !== 'CANCELLED'
                ? array_map(fn ($group) => array_intersect_key($group, array_flip(['round', 'time', 'hole', 'size'])) + [
                    'assigned' => $entry !== null && in_array($entry->id, $group['entryIds'], true),
                ], $this->competition_groups ?? []) : [],
            'results' => $details && $this->status === self::STATUS_RESULTATS_PUBLIES ? ($this->competition_results ?? []) : [],
        ];
    }

    private function localSchedule(): array
    {
        $zone = \App\Services\TournamentTimeZone::NAME;

        return [
            'date' => $this->date?->copy()->setTimezone($zone)->toIso8601String(),
            'registrationOpensAt' => $this->registration_opens_at?->copy()->setTimezone($zone)->toIso8601String(),
            'registrationClosesAt' => $this->registration_closes_at?->copy()->setTimezone($zone)->toIso8601String(),
        ];
    }

    public function configurationIssues(): array
    {
        $issues = [];
        if ($this->golf_course_id && ! $this->competition_format) {
            if ($this->club?->status !== 'ACTIVE') {
                $issues['clubId'] = 'Sélectionnez un golf club actif.';
            }
            if (! $this->golfCourse?->is_active || (int) $this->golfCourse->club_id !== (int) $this->club_id) {
                $issues['courseId'] = 'Sélectionnez un parcours actif appartenant au club.';
            }
        } elseif (! $this->golf_course_id && ! trim((string) $this->course_name)) {
            $issues['courseId'] = 'Renseignez le parcours.';
        }
        if (! $this->date) {
            $issues['date'] = 'Renseignez la date du tournoi.';
        }
        if (! $this->registration_opens_at) {
            $issues['registrationOpensAt'] = 'Renseignez la date d’ouverture des inscriptions.';
        }
        if (! $this->registration_closes_at) {
            $issues['registrationClosesAt'] = 'Renseignez la date de clôture des inscriptions.';
        } elseif ($this->registration_opens_at?->gte($this->registration_closes_at)) {
            $issues['registrationClosesAt'] = 'La clôture doit être postérieure à l’ouverture.';
        } elseif ($this->date && $this->registration_closes_at->gt($this->date)) {
            $issues['registrationClosesAt'] = 'La clôture doit précéder ou coïncider avec le début du tournoi.';
        }

        return $issues;
    }

    public function registrationReopenBlockReason(): ?string
    {
        if (! $this->registration_closes_at) {
            return 'Impossible de rouvrir les inscriptions sans date de clôture.';
        }

        return now()->gte($this->registration_closes_at)
            ? 'Impossible de rouvrir les inscriptions : la date de clôture est atteinte ou dépassée.'
            : null;
    }

    public function windowBlockReason(): ?string
    {
        if ($this->date && now()->gte($this->date)) {
            return 'Ce tournoi est terminé.';
        }
        if ($issues = $this->configurationIssues()) {
            return 'Configuration incomplète. '.implode(' ', $issues);
        }
        $now = now();
        if (! in_array($this->status, [self::STATUS_A_VENIR, self::STATUS_INSCRIPTIONS_OUVERTES], true)) {
            return 'Les inscriptions ne sont pas ouvertes.';
        }
        if ($now->lt($this->registration_opens_at)) {
            return 'La période d’inscription n’a pas commencé.';
        }
        if ($now->gte($this->registration_closes_at)) {
            return 'La période d’inscription est terminée.';
        }

        return $this->status === self::STATUS_A_VENIR
            ? 'L’administration n’a pas encore ouvert les inscriptions.'
            : null;
    }

    public function registrationHasClosed(): bool
    {
        return $this->status === self::STATUS_INSCRIPTIONS_FERMEES
            || ($this->status === self::STATUS_INSCRIPTIONS_OUVERTES && $this->registration_closes_at?->lte(now()));
    }

    public function canAddLateParticipant(): bool
    {
        return $this->registrationHasClosed()
            && $this->date?->isFuture()
            && ($this->competition_format === null || $this->competition_state === 'PUBLISHED')
            && $this->configurationIssues() === [];
    }

    public function toTournamentDto(?User $viewer = null): array
    {
        $nextStatuses = self::nextStatuses($this->status);
        $reopenBlockReason = $this->status === self::STATUS_INSCRIPTIONS_FERMEES
            ? $this->registrationReopenBlockReason()
            : null;
        if ($reopenBlockReason !== null) {
            $nextStatuses = array_values(array_diff($nextStatuses, [self::STATUS_INSCRIPTIONS_OUVERTES]));
        }

        $issues = $this->configurationIssues();
        $count = $this->confirmed_registrations_count ?? $this->confirmedRegistrations()->count();
        $remaining = $this->max_participants === null ? null : max(0, $this->max_participants - $count);
        $isRegistered = $viewer?->normalizedRole() === User::ROLE_PLAYER
            && ($this->viewer_is_registered ?? $this->activeRegistrations()->where('user_id', $viewer->id)->exists());
        $windowReason = $this->windowBlockReason();
        $reason = $windowReason;
        if ($reason === null && $remaining === 0) {
            $reason = 'Le tournoi est complet.';
        }
        if ($reason === null && ! $viewer) {
            $reason = 'Connectez-vous pour vous inscrire.';
        } elseif ($reason === null && ($viewer->normalizedRole() !== User::ROLE_PLAYER || $viewer->status !== 'ACTIVE')) {
            $reason = 'Un compte joueur actif est requis.';
        } elseif ($reason === null && ! \App\Services\RegistrationService::validHandicap($viewer->getRawOriginal('current_handicap'))) {
            $reason = 'Complétez votre handicap (0 à 18, une décimale maximum) avant de vous inscrire.';
        } elseif ($reason === null && $isRegistered) {
            $reason = 'Vous êtes déjà inscrit à ce tournoi.';
        }

        return [
            'id' => (string) $this->id,
            'name' => $this->name,
            'description' => $this->description ?? '',
            'date' => $this->date?->toISOString() ?? '',
            'location' => $this->location,
            'courseName' => $this->golfCourse?->name ?? $this->course_name ?? '',
            'clubId' => $this->club_id === null ? null : (string) $this->club_id,
            'courseId' => $this->golf_course_id === null ? null : (string) $this->golf_course_id,
            'clubName' => $this->club?->name,
            'status' => $this->status,
            'imageUrl' => $this->image_url ?? '/section3.png',
            'entryFee' => (float) $this->entry_fee,
            'maxParticipants' => $this->max_participants,
            'registrationOpensAt' => $this->registration_opens_at?->toISOString(),
            'registrationClosesAt' => $this->registration_closes_at?->toISOString(),
            'localSchedule' => $this->localSchedule(),
            'registeredCount' => (int) $count,
            'remainingPlaces' => $remaining,
            'isRegistered' => $isRegistered,
            'canRegister' => $reason === null,
            'registrationBlockReason' => $reason,
            'configurationIncomplete' => $issues !== [],
            'configurationIssues' => array_values($issues),
            'catalogStatus' => $this->catalogStatus(),
            'registrationOpen' => $windowReason === null,
            'canAddLateParticipant' => $viewer?->isAdmin() && $viewer->isActive() && $this->canAddLateParticipant(),
            'nextStatuses' => $nextStatuses,
            'registrationReopenBlockReason' => $viewer?->isAdmin() ? $reopenBlockReason : null,
        ];
    }
}
