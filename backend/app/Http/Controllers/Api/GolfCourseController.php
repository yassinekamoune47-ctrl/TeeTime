<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Http\Requests\StoreScoringConfigRequest;
use App\Models\Club;
use App\Models\GolfCourse;
use App\Models\User;
use App\Services\LeCercleService;
use App\Services\ScoringConfigurationService;
use App\Traits\ApiResponseTrait;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

class GolfCourseController extends Controller
{
    use ApiResponseTrait;

    public function pars(GolfCourse $course, ScoringConfigurationService $scoring): JsonResponse
    {
        return $this->successResponse($scoring->coursePars($course));
    }

    public function savePars(Request $request, GolfCourse $course, ScoringConfigurationService $scoring): JsonResponse
    {
        $data = $request->validate(StoreScoringConfigRequest::holeRules());

        return $this->successResponse($scoring->saveCoursePars($course, $data['holes'], $request->user()), 'Pars enregistrés.');
    }

    public function index(): JsonResponse
    {
        return response()->json(
            GolfCourse::with('club')->where('is_active', true)->get()
        );
    }

    public function store(Request $request): JsonResponse
    {
        $user = $request->user();

        if (! $this->isAdmin($user) && ! $user?->managedClub) {
            return $this->errorResponse('Unauthorized', 403);
        }

        $validated = $request->validate([
            'club_id' => 'nullable|exists:clubs,id',
            'name' => 'required|string|max:255',
            'description' => 'nullable|string',
            'location' => 'nullable|string|max:255',
            'price_per_player' => 'nullable|numeric|min:0',
            'greenFee' => 'nullable|numeric|min:0',
            'extra_fees' => 'sometimes|nullable|array',
            'extra_fees.*.label' => 'required|string|max:255',
            'extra_fees.*.labelEn' => 'nullable|string|max:255',
            'extra_fees.*.price' => 'nullable|numeric|min:0',
            'extra_fees.*.priceMax' => 'nullable|numeric|min:0',
            'number_of_holes' => 'nullable|integer|min:1|max:36',
            'holeCount' => 'nullable|integer|min:1|max:36',
            'image' => 'nullable|string|max:255',
            'is_active' => 'sometimes|boolean',
        ]);

        if (empty($validated['club_id'])) {
            $validated['club_id'] = $user?->managedClub?->id;

            if (empty($validated['club_id'])) {
                return $this->errorResponse('A club is required to create a course', 422);
            }
        } elseif (! $this->canManageCourseClub($user, (int) $validated['club_id'])) {
            return $this->errorResponse('Unauthorized', 403);
        }

        if (isset($validated['greenFee']) && ! isset($validated['price_per_player'])) {
            $validated['price_per_player'] = $validated['greenFee'];
        }
        if (isset($validated['holeCount']) && ! isset($validated['number_of_holes'])) {
            $validated['number_of_holes'] = $validated['holeCount'];
        }
        if (empty($validated['location'])) {
            $validated['location'] = Club::find($validated['club_id'])?->city ?? 'Morocco';
        }

        if ($request->hasFile('imagesUrls')) {
            $file = is_array($request->file('imagesUrls')) ? $request->file('imagesUrls')[0] : $request->file('imagesUrls');
            $path = $file->store('courses', 'public');
            $validated['image'] = '/storage/' . $path;
        }

        $golfCourse = DB::transaction(function () use ($validated, $user) {
            $course = GolfCourse::create($validated)->refresh();
            if ($this->isAdmin($user) && $course->is_active) {
                app(LeCercleService::class)->announce('NEW_GOLF_COURSE', $course->id, $course->name);
            }

            return $course;
        }, 3);

        return $this->successResponse($golfCourse->toCourseDto(), 'Course created successfully', 201);
    }

    public function show(string $id): JsonResponse
    {
        $golfCourse = GolfCourse::with('club')->findOrFail($id);

        return $this->successResponse($golfCourse->toCourseDto());
    }

    public function update(Request $request, ?string $id = null): JsonResponse
    {
        $targetId = $id ?? $request->input('id');
        $golfCourse = GolfCourse::findOrFail($targetId);

        if (! $this->canManageCourseClub($request->user(), $golfCourse->club_id)) {
            return $this->errorResponse('Unauthorized', 403);
        }

        $validated = $request->validate([
            'club_id' => 'sometimes|nullable|exists:clubs,id',
            'name' => 'sometimes|required|string|max:255',
            'description' => 'nullable|string',
            'location' => 'sometimes|nullable|string|max:255',
            'price_per_player' => 'sometimes|nullable|numeric|min:0',
            'greenFee' => 'sometimes|nullable|numeric|min:0',
            'extra_fees' => 'sometimes|nullable|array',
            'extra_fees.*.label' => 'required|string|max:255',
            'extra_fees.*.labelEn' => 'nullable|string|max:255',
            'extra_fees.*.price' => 'nullable|numeric|min:0',
            'extra_fees.*.priceMax' => 'nullable|numeric|min:0',
            'number_of_holes' => 'sometimes|nullable|integer|min:1|max:36',
            'holeCount' => 'sometimes|nullable|integer|min:1|max:36',
            'image' => 'nullable|string|max:255',
            'status' => 'sometimes|nullable|string|in:ACTIVE,SUSPENDED,ARCHIVED',
            'is_active' => 'sometimes|boolean',
        ]);

        if (isset($validated['greenFee'])) {
            $validated['price_per_player'] = $validated['greenFee'];
        }
        if (isset($validated['holeCount'])) {
            $validated['number_of_holes'] = $validated['holeCount'];
        }

        if ($request->hasFile('imagesUrls')) {
            $file = is_array($request->file('imagesUrls')) ? $request->file('imagesUrls')[0] : $request->file('imagesUrls');
            $path = $file->store('courses', 'public');
            $validated['image'] = '/storage/' . $path;
        }

        if (isset($validated['status'])) {
            $validated['is_active'] = $validated['status'] === 'ACTIVE';
            unset($validated['status']);
        }

        $golfCourse = DB::transaction(function () use ($request, $targetId, $validated) {
            $course = GolfCourse::whereKey($targetId)->lockForUpdate()->firstOrFail();
            abort_unless($this->canManageCourseClub($request->user(), $course->club_id), 403);
            $wasActive = $course->is_active;
            $course->update($validated);
            if ($this->isAdmin($request->user()) && ! $wasActive && $course->is_active) {
                app(LeCercleService::class)->announce('NEW_GOLF_COURSE', $course->id, $course->name);
            }

            return $course;
        }, 3);

        return $this->successResponse($golfCourse->toCourseDto(), 'Course updated successfully');
    }

    public function destroy(Request $request, string $id): JsonResponse
    {
        DB::transaction(function () use ($request, $id) {
            $golfCourse = GolfCourse::whereKey($id)->lockForUpdate()->firstOrFail();
            abort_unless($request->user()->status === 'ACTIVE'
                && $this->canManageCourseClub($request->user(), $golfCourse->club_id), 403);

            if ($golfCourse->reservations()->exists()
                || DB::table('time_slots')->where('golf_course_id', $id)->exists()
                || DB::table('tournaments')->where('golf_course_id', $id)->exists()) {
                abort(409, 'Ce parcours est lié à des réservations, créneaux ou tournois. Sa suppression est bloquée.');
            }
            $golfCourse->delete();
        }, 3);

        return $this->successResponse(null, 'Golf course deleted successfully');
    }

    private function isAdmin(?User $user): bool
    {
        return $user?->isAdmin() === true;
    }

    private function canManageCourseClub(?User $user, ?int $clubId): bool
    {
        if (! $user) {
            return false;
        }

        if ($this->isAdmin($user)) {
            return true;
        }

        $club = $user->managedClub;

        return $club !== null && $clubId !== null && (int) $club->id === (int) $clubId;
    }
}
