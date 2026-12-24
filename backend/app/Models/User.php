<?php

namespace App\Models;

use Database\Factories\UserFactory;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Relations\BelongsToMany;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Database\Eloquent\Relations\HasOne;
use Illuminate\Foundation\Auth\User as Authenticatable;
use Illuminate\Notifications\Notifiable;
use Laravel\Sanctum\HasApiTokens;

class User extends Authenticatable
{
    /** @use HasFactory<UserFactory> */
    use HasApiTokens, HasFactory, Notifiable;

    public const COUNTRY_CALLING_CODE_RULE = 'regex:/^\+?[1-9][0-9]{0,2}$/D';

    // Accept grouping separators while requiring 4 to 15 digits.
    public const PHONE_NUMBER_RULE = 'regex:/^\+?(?=(?:[^0-9]*[0-9]){4,15}[^0-9]*$)[0-9() .-]+$/D';

    public const ROLE_PLAYER = 'PLAYER';

    public const ROLE_MANAGER = 'MANAGER';

    /** Stored role for newly provisioned single-club managers. */
    public const ROLE_CLUB_MANAGER = 'CLUB_MANAGER';

    public const ROLE_SCOREKEEPER = 'SCOREKEEPER';

    public const ROLE_ADMIN = 'ADMIN';

    public const ADMIN_ROLE_ALIASES = ['ADMIN', 'ROLE_ADMIN', 'ADMIN_APEX', 'ROLE_ADMIN_APEX', 'APEX_ADMIN', 'ROLE_APEX_ADMIN'];

    public const STATUS_ACTIVE = 'ACTIVE';

    public const STATUS_SUSPENDED = 'SUSPENDED';

    public const STATUSES = [self::STATUS_ACTIVE, self::STATUS_SUSPENDED];

    protected $attributes = ['status' => self::STATUS_ACTIVE];

    /**
     * The attributes that are mass assignable.
     *
     * @var list<string>
     */
    protected $fillable = [
        'name',
        'first_name',
        'last_name',
        'email',
        'google_id',
        'totp_secret',
        'pending_totp_secret',
        'password',
        'role',
        'phone_number',
        'country_calling_code',
        'frmgl_license_number',
        'current_handicap',
        'status',
        'gender',
        'avatar_url',
        'bio',
        'birth_date',
        'is_totp_enabled',
    ];

    /**
     * The attributes that should be hidden for serialization.
     *
     * @var list<string>
     */
    protected $hidden = [
        'password',
        'remember_token',
    ];

    /**
     * Get the attributes that should be cast.
     *
     * @return array<string, string>
     */
    protected function casts(): array
    {
        return [
            'email_verified_at' => 'datetime',
            'le_cercle_subscribed_at' => 'datetime',
            'birth_date' => 'date',
            'current_handicap' => 'decimal:1',
            'is_totp_enabled' => 'boolean',
            'totp_secret' => 'encrypted',
            'pending_totp_secret' => 'encrypted',
            'password' => 'hashed',
        ];
    }

    public function managedClub(): HasOne
    {
        return $this->hasOne(Club::class, 'owner_id');
    }

    public function reservations(): HasMany
    {
        return $this->hasMany(Reservation::class);
    }

    public function membershipRequests(): HasMany
    {
        return $this->hasMany(MembershipRequest::class);
    }

    public function clubMembers(): HasMany
    {
        return $this->hasMany(ClubMember::class);
    }

    public function notifications(): HasMany
    {
        return $this->hasMany(Notification::class);
    }

    public function userNotifications(): HasMany
    {
        return $this->hasMany(UserNotification::class);
    }

    public function sharedNotifications(): BelongsToMany
    {
        return $this->belongsToMany(Notification::class, 'user_notifications')
            ->withPivot('is_read')->withTimestamps();
    }

    /**
     * users.role is a free varchar and carries legacy or hand-written spellings
     * ('ROLE_MANAGER', 'Admin APEX'), so every role comparison goes through this
     * canonical form.
     */
    public function normalizedRole(): string
    {
        $role = trim((string) $this->role);
        $role = preg_replace('/^ROLE_/i', '', $role);
        $role = strtoupper(str_replace([' ', '-'], '_', (string) $role));

        // CLUB_MANAGER is the explicit name used for provisioned club leads;
        // keep its permissions compatible with the legacy MANAGER role.
        if ($role === self::ROLE_CLUB_MANAGER) {
            return self::ROLE_MANAGER;
        }

        return in_array($role, ['ADMIN_APEX', 'APEX_ADMIN'], true) ? self::ROLE_ADMIN : $role;
    }

    public function isAdmin(): bool
    {
        return $this->normalizedRole() === self::ROLE_ADMIN;
    }

    public function isActive(): bool
    {
        return $this->status === self::STATUS_ACTIVE;
    }

    public function toUserDto(): array
    {
        $club = $this->managedClub;

        return [
            'id' => (string) $this->id,
            'firstName' => $this->first_name ?? explode(' ', $this->name)[0] ?? '',
            'lastName' => $this->last_name ?? (count(explode(' ', $this->name)) > 1 ? implode(' ', array_slice(explode(' ', $this->name), 1)) : ''),
            'username' => $this->name,
            'email' => $this->email,
            'phoneNumber' => $this->phone_number ?? '',
            'countryCallingCode' => $this->country_calling_code,
            'frmglLicenseNumber' => $this->frmgl_license_number,
            'currentHandicap' => $this->current_handicap === null ? null : (float) $this->current_handicap,
            'status' => $this->status ?? 'ACTIVE',
            'gender' => $this->gender,
            'avatarURL' => $this->avatar_url ?? '',
            'bio' => $this->bio ?? '',
            'birthDate' => $this->birth_date ? $this->birth_date->format('Y-m-d') : null,
            'role' => $this->normalizedRole() !== '' ? $this->normalizedRole() : self::ROLE_PLAYER,
            'registerAt' => $this->created_at ? $this->created_at->toISOString() : '',
            'clubId' => $club ? (string) $club->id : '',
            'clubName' => $club ? $club->name : '',
            'isTotpEnabled' => (bool) $this->is_totp_enabled,
        ];
    }
}
