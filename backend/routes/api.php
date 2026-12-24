<?php

use App\Http\Controllers\Api\AuthController;
use App\Http\Controllers\Api\ApexRegistrationController;
use App\Http\Controllers\Api\CompetitionController;
use App\Http\Controllers\Api\ClubController;
use App\Http\Controllers\Api\ClubManagerController;
use App\Http\Controllers\Api\ClubTournamentController;
use App\Http\Controllers\Api\ClubMemberController;
use App\Http\Controllers\Api\ClubSubscriptionController;
use App\Http\Controllers\Api\ClubSubscriptionPaymentController;
use App\Http\Controllers\Api\DashboardController;
use App\Http\Controllers\Api\GolfCourseController;
use App\Http\Controllers\Api\HoleScoreController;
use App\Http\Controllers\Api\LeCercleController;
use App\Http\Controllers\Api\LiveLeaderboardController;
use App\Http\Controllers\Api\MembershipController;
use App\Http\Controllers\Api\MfaController;
use App\Http\Controllers\Api\NotificationController;
use App\Http\Controllers\Api\PasswordRecoveryController;
use App\Http\Controllers\Api\ProductController;
use App\Http\Controllers\Api\ProductOrderController;
use App\Http\Controllers\Api\ReservationController;
use App\Http\Controllers\Api\ResponsibleController;
use App\Http\Controllers\Api\ScorecardController;
use App\Http\Controllers\Api\ScoringAdminController;
use App\Http\Controllers\Api\SessionController;
use App\Http\Controllers\Api\TimeSlotController;
use App\Http\Controllers\Api\TournamentController;
use App\Http\Controllers\Api\TournamentScoringConfigController;
use App\Http\Controllers\Api\UserController;
use App\Http\Middleware\RequireActiveAccount;
use Illuminate\Support\Facades\Route;

/*
|--------------------------------------------------------------------------
| Teepal Executive API Routes
|--------------------------------------------------------------------------
|
| Public routes are limited to authentication and read-only catalog data
| (clubs, courses, membership plans, tournaments, products). Everything that
| returns or mutates account-owned data lives behind auth:sanctum.
|
*/

// ─── Authentication ───
Route::post('/login', [AuthController::class, 'login'])->middleware('throttle:apex-login');
Route::post('/auth/google/profile', [\App\Http\Controllers\Api\GoogleAuthController::class, 'finalizeProfile'])->middleware('throttle:5,1');
Route::post('/mfa/verify', [MfaController::class, 'verifyLogin'])->middleware('throttle:5,1');
Route::post('/auth/sign-up', [AuthController::class, 'signup'])->middleware('throttle:apex-signup');
Route::prefix('auth/password')->controller(PasswordRecoveryController::class)->group(function () {
    Route::post('/request', 'requestCode')->middleware('throttle:apex-password-request');
    Route::post('/verify', 'verifyCode')->middleware('throttle:apex-password-confirm');
    Route::post('/reset', 'reset')->middleware('throttle:apex-password-confirm');
});
Route::get('/auth/me', [AuthController::class, 'me'])->middleware(['auth:sanctum', RequireActiveAccount::class]);
Route::post('/auth/logout', [AuthController::class, 'logout']);
Route::post('/le-cercle/subscribe', [LeCercleController::class, 'store'])->middleware('throttle:10,1');

// ─── Public catalog ───
Route::get('/clubs', [ClubController::class, 'index']);
Route::get('/clubs/my-club', [ClubController::class, 'getMyClub'])
    ->middleware(['auth:sanctum', RequireActiveAccount::class]);
Route::get('/clubs/{club}', [ClubController::class, 'show']);
Route::post('/clubs/all', [ClubController::class, 'searchClubs']);

Route::get('/golf-courses', [GolfCourseController::class, 'index']);
Route::get('/golf-courses/{golf_course}', [GolfCourseController::class, 'show']);

Route::post('/time-slots/search', [TimeSlotController::class, 'searchTimeSlots']);
Route::get('/time-slots/course', [TimeSlotController::class, 'searchCourseTimeSlots']);
Route::get('/time-slots/available-dates', [TimeSlotController::class, 'availableDates']);

Route::post('/memberships/all', [MembershipController::class, 'searchAll']);
Route::get('/memberships/{membership}', [MembershipController::class, 'show']);

Route::match(['get', 'post'], '/tournaments/public-search', [TournamentController::class, 'publicSearch']);
Route::get('/tournaments/{id}', [TournamentController::class, 'show'])->whereNumber('id');
Route::get('/tournaments/{tournament}/leaderboard', [LiveLeaderboardController::class, 'show'])
    ->whereNumber('tournament');

Route::get('/products', [ProductController::class, 'index']);
Route::get('/products/{id}', [ProductController::class, 'show'])->whereNumber('id');

// ─── Authenticated routes ───
Route::middleware(['auth:sanctum', RequireActiveAccount::class, \App\Http\Middleware\RestrictScorekeeper::class])->group(function () {
    Route::middleware('can:manage-scoring')->group(function () {
        Route::get('/admin/golf-courses/{course}/pars', [GolfCourseController::class, 'pars'])->whereNumber('course');
        Route::put('/admin/golf-courses/{course}/pars', [GolfCourseController::class, 'savePars'])->whereNumber('course');
    });
    Route::controller(\App\Http\Controllers\Api\ScorekeeperController::class)->group(function () {
        Route::middleware('can:manage-scoring')->group(function () {
            Route::get('/admin/scorekeepers', 'index');
            Route::post('/admin/scorekeepers', 'store');
            Route::put('/admin/scorekeepers/{user}', 'promote')->whereNumber('user');
            Route::get('/admin/tournaments/{tournament}/scoring/groups', 'groups')->whereNumber('tournament');
            Route::put('/admin/tournaments/{tournament}/scoring/groups/{groupId}', 'assign')->whereNumber('tournament');
        });
        Route::get('/scorekeeper/assignments', 'assignments')->name('scorekeeper.assignments');
        Route::get('/scorekeeper/tournaments/{tournament}', 'workspace')->whereNumber('tournament')->name('scorekeeper.workspace');
    });
    Route::prefix('admin/tournaments/{tournament}/scoring')->where(['tournament' => '[0-9]+'])->group(function () {
        Route::middleware('can:manage-scoring')->group(function () {
            Route::get('/leaderboard', [LiveLeaderboardController::class, 'admin']);
            Route::get('/configuration', [TournamentScoringConfigController::class, 'show']);
            Route::put('/configuration', [TournamentScoringConfigController::class, 'store']);
            Route::post('/scorecards', [ScorecardController::class, 'store']);
            Route::post('/freeze', [ScoringAdminController::class, 'freeze']);
            Route::post('/lock', [ScoringAdminController::class, 'lock']);
            Route::post('/publish', [ScoringAdminController::class, 'publish']);
            Route::post('/reopen', [ScoringAdminController::class, 'reopen']);
        });
        Route::middleware('can:enter-scores')->group(function () {
            Route::get('/scorecards', [ScorecardController::class, 'index'])->name('scorekeeper.cards');
            Route::post('/scorecards/{scorecard}/holes/{hole}', [HoleScoreController::class, 'store'])->whereNumber(['scorecard', 'hole'])->name('scorekeeper.store');
            Route::patch('/scorecards/{scorecard}/holes/{hole}', [HoleScoreController::class, 'update'])->whereNumber(['scorecard', 'hole'])->name('scorekeeper.update');
        });
    });

    Route::get('/auth/session', [SessionController::class, 'status'])->name('scorekeeper.session');
    Route::post('/auth/session/activity', [SessionController::class, 'activity'])->name('scorekeeper.activity');
    Route::get('/admin/settings/session', [SessionController::class, 'settings']);
    Route::put('/admin/settings/session', [SessionController::class, 'updateSettings']);

    Route::get('/admin/audit', [\App\Http\Controllers\Api\AuditController::class, 'index']);

    Route::prefix('admin/planning')->controller(\App\Http\Controllers\Api\AdminPlanningController::class)->group(function () {
        Route::get('/catalog', 'catalog');
        Route::get('/', 'index');
        Route::post('/', 'store');
        Route::post('/publish', 'publish');
        Route::put('/{slot}', 'update')->whereNumber('slot');
        Route::delete('/{slot}', 'destroy')->whereNumber('slot');
    });

    Route::prefix('admin/responsibles')->controller(ResponsibleController::class)->group(function () {
        Route::get('/', 'index');
        Route::post('/', 'store');
        Route::put('/{responsible}', 'update')->whereNumber('responsible');
        Route::patch('/{responsible}/status', 'setStatus')->whereNumber('responsible');
        Route::post('/{responsible}/reset-password', 'resetPassword')->whereNumber('responsible');
        Route::patch('/{responsible}/club', 'reassignClub')->whereNumber('responsible');
    });

    Route::prefix('admin/test-data')->controller(\App\Http\Controllers\Api\TestDataController::class)->group(function () {
        Route::get('/', 'index');
        Route::get('/record', 'inspect');
        Route::post('/markers', 'mark');
        Route::delete('/markers/{id}', 'unmark')->whereNumber('id');
        Route::post('/preview', 'preview');
        Route::delete('/', 'destroy');
    });
    Route::get('/me/competition-entries', [CompetitionController::class, 'mine']);
    Route::post('/competitions/{id}/access', [CompetitionController::class, 'access'])->whereNumber('id')->middleware('throttle:12,1');
    Route::post('/competitions/{id}/entries', [CompetitionController::class, 'register'])->whereNumber('id')->middleware('throttle:12,1');
    Route::get('/admin/tournaments/{id}/conversion-preview', [\App\Http\Controllers\Api\TournamentConversionController::class, 'preview'])->whereNumber('id');
    Route::post('/admin/tournaments/{id}/convert-to-competition', [\App\Http\Controllers\Api\TournamentConversionController::class, 'convert'])->whereNumber('id');
    Route::prefix('admin/competitions')->group(function () {
        Route::get('/', [CompetitionController::class, 'adminIndex']);
        Route::post('/', [CompetitionController::class, 'save']);
        Route::get('/{id}', [CompetitionController::class, 'adminShow'])->whereNumber('id');
        Route::put('/{id}', [CompetitionController::class, 'save'])->whereNumber('id');
        Route::delete('/{id}', [CompetitionController::class, 'destroy'])->whereNumber('id');
        Route::get('/{id}/deletion-preview', [CompetitionController::class, 'deletionPreview'])->whereNumber('id');
        Route::patch('/{id}/lifecycle', [CompetitionController::class, 'lifecycle'])->whereNumber('id');
        Route::patch('/{id}/entries/{entry}', [CompetitionController::class, 'decide'])->whereNumber(['id', 'entry']);
        Route::post('/{id}/entries', [CompetitionController::class, 'invite'])->whereNumber('id');
        Route::patch('/{id}/entries/{entry}/payment', [CompetitionController::class, 'updatePayment'])->whereNumber(['id', 'entry']);
        Route::delete('/{id}/entries/{entry}', [CompetitionController::class, 'cancelEntry'])->whereNumber(['id', 'entry']);
        Route::put('/{id}/groups', [CompetitionController::class, 'groups'])->whereNumber('id');
        Route::put('/{id}/results', [CompetitionController::class, 'results'])->whereNumber('id');
    });
    Route::post('/mfa/setup', [MfaController::class, 'setup'])->middleware('throttle:5,1');
    Route::get('/mfa/setup', [MfaController::class, 'pendingSetup'])->middleware('throttle:10,1');
    Route::post('/mfa/confirm', [MfaController::class, 'confirm'])->middleware('throttle:5,1');
    Route::post('/mfa/disable', [MfaController::class, 'disable'])->middleware('throttle:5,1');

    // ─── Clubs management ───
    // Specific paths must be registered before the {club} wildcard.
    Route::post('/clubs/add', [ClubController::class, 'store']);
    Route::patch('/clubs/update', [ClubController::class, 'updateFromFormData']);
    Route::patch('/clubs/reassign', [ClubController::class, 'reassign']);
    Route::post('/clubs/{club}/responsible', [ClubManagerController::class, 'store'])->whereNumber('club');
    Route::put('/clubs/{club}/responsible', [ClubManagerController::class, 'update'])->whereNumber('club');
    Route::patch('/clubs/{club}/responsible/status', [ClubManagerController::class, 'setStatus'])->whereNumber('club');
    Route::post('/clubs/{club}/responsible/reset-password', [ClubManagerController::class, 'resetPassword'])->whereNumber('club');
    Route::get('/manager/tournaments', [ClubTournamentController::class, 'index']);
    Route::get('/manager/tournaments/time-zone', [ClubTournamentController::class, 'timeZone']);
    Route::post('/manager/tournaments', [ClubTournamentController::class, 'store']);
    Route::put('/manager/tournaments/{id}', [ClubTournamentController::class, 'update'])->whereNumber('id');
    Route::patch('/clubs/change-status', [ClubController::class, 'changeStatus']);
    Route::post('/clubs', [ClubController::class, 'store']);
    Route::put('/clubs/{club}', [ClubController::class, 'update']);
    Route::patch('/clubs/{club}', [ClubController::class, 'update']);
    Route::delete('/clubs/{club}', [ClubController::class, 'destroy']);

    // ─── Golf courses management ───
    Route::post('/courses/add', [GolfCourseController::class, 'store']);
    Route::patch('/courses/update', [GolfCourseController::class, 'update']);
    Route::delete('/courses/delete/{id}', [GolfCourseController::class, 'destroy']);

    // ─── Users & Profile ───
    Route::post('/users/all', [UserController::class, 'searchUsers']);
    Route::get('/users/{user}/registration-history', [UserController::class, 'registrationHistory'])->whereNumber('user');
    Route::post('/users/managers', [UserController::class, 'getManagers']);
    Route::patch('/users/change-status', [UserController::class, 'changeStatus']);
    Route::delete('/users/{id}', [UserController::class, 'destroy'])->whereNumber('id');
    Route::patch('/users/updateMyData', [UserController::class, 'updateMyData']);
    Route::put('/users/updateMyPassword', [UserController::class, 'updateMyPassword']);
    Route::put('/users/updateMyPP', [UserController::class, 'updateMyProfilePicture']);

    // ─── Time slots & planning ───
    Route::post('/time-slots/manager', [TimeSlotController::class, 'searchManagerTimeSlots']);
    Route::post('/time-slots/add', [TimeSlotController::class, 'createTimeSlot']);
    Route::put('/time-slots/update-status', [TimeSlotController::class, 'updateTimeSlotStatus']);

    // ─── Reservations ───
    Route::post('/reservations/player/list', [ReservationController::class, 'searchPlayerReservations']);
    Route::get('/reservations/club', [ReservationController::class, 'searchClubReservations']);
    Route::put('/reservations/update-status', [ReservationController::class, 'updateStatus']);
    Route::post('/reservations', [ReservationController::class, 'store']);
    Route::post('/reservations/add', [ReservationController::class, 'store']);
    Route::post('/reservations/book', [ReservationController::class, 'store']);
    Route::patch('/reservations/{id}/cancel', [ReservationController::class, 'cancel']);
    Route::delete('/reservations/{id}', [ReservationController::class, 'cancel'])->whereNumber('id');

    // ─── Memberships & requests ───
    Route::apiResource('club-members', ClubMemberController::class)->only(['index', 'store', 'show', 'update', 'destroy']);
    Route::get('/club-members/{clubMember}/cin/{side}', [ClubMemberController::class, 'showCin'])->whereNumber('clubMember')->whereIn('side', ['front', 'back']);
    Route::post('/club-members/{clubMember}/cin/{side}', [ClubMemberController::class, 'uploadCin'])->whereNumber('clubMember')->whereIn('side', ['front', 'back']);
    Route::delete('/club-members/{clubMember}/cin/{side}', [ClubMemberController::class, 'deleteCin'])->whereNumber('clubMember')->whereIn('side', ['front', 'back']);
    Route::get('/club-subscriptions/members', [ClubSubscriptionController::class, 'members']);
    Route::get('/club-subscriptions/formulas', [ClubSubscriptionController::class, 'formulas']);
    Route::get('/club-subscriptions', [ClubSubscriptionController::class, 'index']);
    Route::post('/club-subscriptions', [ClubSubscriptionController::class, 'store']);
    Route::get('/club-subscriptions/{clubSubscription}', [ClubSubscriptionController::class, 'show'])->whereNumber('clubSubscription');
    Route::put('/club-subscriptions/{clubSubscription}', [ClubSubscriptionController::class, 'update'])->whereNumber('clubSubscription');
    Route::delete('/club-subscriptions/{clubSubscription}', [ClubSubscriptionController::class, 'destroy'])->whereNumber('clubSubscription');
    Route::get('/club-payments', [ClubSubscriptionPaymentController::class, 'index']);
    Route::get('/club-payments/options', [ClubSubscriptionPaymentController::class, 'options']);
    Route::post('/club-payments', [ClubSubscriptionPaymentController::class, 'store']);
    Route::get('/club-payments/{payment}/attachment', [ClubSubscriptionPaymentController::class, 'showAttachment'])->whereNumber('payment');
    Route::patch('/club-payments/{payment}/mark-paid', [ClubSubscriptionPaymentController::class, 'markPaid'])->whereNumber('payment');
    Route::delete('/club-payments/{payment}', [ClubSubscriptionPaymentController::class, 'destroy'])->whereNumber('payment');
    Route::post('/memberships/getMyMemberships', [MembershipController::class, 'getMyMemberships']);
    Route::post('/memberships/player/clubs', [MembershipController::class, 'searchPlayerClubs']);
    Route::post('/memberships/add', [MembershipController::class, 'store']);
    Route::patch('/memberships/update', [MembershipController::class, 'update']);
    Route::get('/membership-catalog', [MembershipController::class, 'catalog']);
    Route::delete('/memberships/{id}', [MembershipController::class, 'destroy'])->whereNumber('id');
    Route::get('/admin/membership-offers', [MembershipController::class, 'adminOffers']);

    Route::post('/memberships-requests/all', [MembershipController::class, 'searchRequests']);
    Route::post('/memberships-requests/members', [MembershipController::class, 'searchMembers']);
    Route::post('/memberships-requests/request', [MembershipController::class, 'requestMembership']);
    Route::post('/memberships-requests/accept', [MembershipController::class, 'acceptRequest']);
    Route::post('/memberships-requests/reject', [MembershipController::class, 'rejectRequest']);
    Route::patch('/memberships-requests/mark-paid', [MembershipController::class, 'markRequestPaid']);

    // ─── Tournaments management (APEX Admin only) ───
    Route::get('/tournaments/time-zone', [TournamentController::class, 'timeZone']);
    Route::post('/tournaments/search', [TournamentController::class, 'search']);
    Route::post('/tournaments', [TournamentController::class, 'store']);
    Route::put('/tournaments', [TournamentController::class, 'update']);
    Route::delete('/tournaments/{id}', [TournamentController::class, 'destroy'])->whereNumber('id');
    Route::get('/tournaments/{id}/deletion-preview', [TournamentController::class, 'deletionPreview'])->whereNumber('id');
    Route::get('/tournaments/{id}/deletion-registrations/{registration}', [TournamentController::class, 'deletionRegistration'])->whereNumber(['id', 'registration']);
    Route::post('/tournaments/{id}/deletion-registrations/{registration}/confirm-test', [TournamentController::class, 'confirmDeletionRegistrationTest'])->whereNumber(['id', 'registration']);
    Route::post('/tournaments/{id}/deletion-registrations/confirm-test', [TournamentController::class, 'confirmDeletionRegistrationsTest'])->whereNumber('id');

    // APEX registrations are intentionally separate from Teepal reservations.
    Route::get('/tournaments/{id}/participants', [ApexRegistrationController::class, 'participants']);
    Route::get('/me/registrations', [ApexRegistrationController::class, 'mine']);

    Route::get('/admin/tournaments/registrations', [ApexRegistrationController::class, 'adminIndex']);


    Route::get('/admin/tournaments/{id}/registrations', [ApexRegistrationController::class, 'adminList']);
    Route::get('/admin/tournaments/{id}/participants.csv', [ApexRegistrationController::class, 'export']);
    Route::get('/admin/players', [ApexRegistrationController::class, 'players']);
    Route::get('/admin/guests', [ApexRegistrationController::class, 'guests']);
    Route::get('/admin/guests/{id}/merge-preview', [ApexRegistrationController::class, 'guestMergePreview'])->whereNumber('id');
    Route::post('/admin/guests/{id}/merge', [ApexRegistrationController::class, 'mergeGuest'])->whereNumber('id');
    Route::get('/admin/{kind}/{id}/deletion-preview', [ApexRegistrationController::class, 'participantDeletionPreview'])
        ->whereIn('kind', ['players', 'guests'])->whereNumber('id');
    Route::delete('/admin/{kind}/{id}', [ApexRegistrationController::class, 'deleteParticipant'])
        ->whereIn('kind', ['players', 'guests'])->whereNumber('id');
    Route::get('/dashboard/apex', [ApexRegistrationController::class, 'dashboard']);
    Route::middleware('throttle:apex-registration')->group(function () {
        Route::post('/tournaments/{id}/registrations', [ApexRegistrationController::class, 'store']);
        Route::post('/registrations/{id}/cancel', [ApexRegistrationController::class, 'cancel']);
        Route::delete('/registrations/{id}', [ApexRegistrationController::class, 'cancel'])->whereNumber('id');
        Route::post('/admin/tournaments/{id}/participants', [ApexRegistrationController::class, 'manualAdd']);
        Route::patch('/admin/registrations/{id}', [ApexRegistrationController::class, 'updateHandicap']);
        Route::patch('/admin/registrations/{id}/payment', [ApexRegistrationController::class, 'updatePayment'])->whereNumber('id');
        Route::patch('/admin/players/{id}', [ApexRegistrationController::class, 'updatePlayer']);
        Route::post('/admin/guests', [ApexRegistrationController::class, 'createGuest']);
        Route::put('/admin/guests/{id}', [ApexRegistrationController::class, 'updateGuest']);
        Route::patch('/admin/guests/{id}/archive', [ApexRegistrationController::class, 'archiveGuest']);
    });

    // ─── Boutique management ───
    Route::get('/products/manage', [ProductController::class, 'manage']);
    Route::post('/products', [ProductController::class, 'store']);
    Route::post('/products/{id}', [ProductController::class, 'update']);
    Route::put('/products/{id}/variants', [ProductController::class, 'updateVariants']);
    Route::delete('/products/{id}', [ProductController::class, 'destroy']);

    Route::get('/product-orders/mine', [ProductOrderController::class, 'mine']);
    Route::get('/product-orders/manager-summary', [ProductOrderController::class, 'managerSummary']);
    Route::get('/product-orders', [ProductOrderController::class, 'index']);
    Route::post('/product-orders', [ProductOrderController::class, 'store']);
    Route::post('/product-orders/pay', [ProductOrderController::class, 'pay']);
    Route::put('/product-orders/update-status', [ProductOrderController::class, 'updateStatus']);

    // ─── Dashboards ───
    Route::get('/dashboard/admin/details', [DashboardController::class, 'adminDetails']);
    Route::get('/dashboard/admin', [DashboardController::class, 'adminDashboard']);
    Route::get('/dashboard/manager', [DashboardController::class, 'managerDashboard']);
    Route::get('/dashboard/player', [DashboardController::class, 'playerDashboard']);

    // ─── Notifications ───
    Route::get('/notifications', [NotificationController::class, 'index']);
    Route::get('/notifications/unread-count', [NotificationController::class, 'unreadCount']);
    Route::patch('/notifications/{id}/read', [NotificationController::class, 'markAsRead']);
    Route::patch('/notifications/read-all', [NotificationController::class, 'markAllAsRead']);
});
