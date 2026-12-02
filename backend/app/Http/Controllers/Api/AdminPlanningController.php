<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Club;
use App\Models\GolfCourse;
use App\Models\TimeSlot;
use Carbon\Carbon;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

class AdminPlanningController extends Controller
{
    public function catalog(Request $request)
    {
        $this->authorizeAdmin($request);

        return response()->json(['data' => [
            'clubs' => Club::with('golfCourses:id,club_id,name,is_active')->orderBy('name')
                ->get(['id', 'name'])->map(fn (Club $club) => [
                    'id' => $club->id, 'name' => $club->name, 'courses' => $club->golfCourses,
                ]),
            'start' => GolfCourse::bookingWindowStart()->toDateString(),
            'end' => GolfCourse::bookingWindowEnd()->toDateString(),
        ]]);
    }

    public function index(Request $request)
    {
        $this->authorizeAdmin($request);
        $data = $request->validate([
            'courseId' => 'required|exists:golf_courses,id',
            'date' => 'required|date_format:Y-m-d',
        ]);
        $start = Carbon::parse($data['date'])->startOfDay();

        return response()->json(['data' => TimeSlot::withBookedPlayers()->withExists('reservations')
            ->where('golf_course_id', $data['courseId'])
            ->where('start_time', '>=', $start)->where('start_time', '<', $start->copy()->addDay())
            ->orderBy('start_time')->orderBy('id')->get()->map(function (TimeSlot $slot) {
                $booked = $slot->booked_players_count;

                return [
                    'id' => $slot->id, 'date' => $slot->start_time->toDateString(),
                    'time' => $slot->start_time->format('H:i'), 'capacity' => $slot->max_players,
                    'booked' => $booked, 'hasReservations' => $slot->reservations_exists,
                    'status' => $slot->is_draft ? 'DRAFT' : ($slot->status === 'CLOSED' ? 'CLOSED' :
                        ($booked >= $slot->max_players ? 'FULL' : 'PUBLISHED')),
                ];
            })]);
    }

    public function store(Request $request)
    {
        $this->authorizeAdmin($request);
        $data = $request->validate([
            'courseId' => 'required|integer|exists:golf_courses,id',
            'dates' => 'required|array|list|min:1|max:14',
            'dates.*' => 'required|date_format:Y-m-d|distinct',
            'times' => 'required|array|list|min:1|max:96',
            'times.*' => 'required|date_format:H:i|distinct',
            'capacity' => 'required|integer|between:1,4',
        ]);

        $count = DB::transaction(function () use ($data) {
            $course = GolfCourse::whereKey($data['courseId'])->lockForUpdate()->firstOrFail();
            $starts = [];
            foreach ($data['dates'] as $date) {
                foreach ($data['times'] as $time) {
                    $start = Carbon::parse("$date $time");
                    $this->validateDeparture($course, $start);
                    $starts[] = $start;
                }
            }

            $existing = $course->timeSlots()->whereIn('start_time', $starts)->first();
            if ($existing) {
                $this->fail('Un départ existe déjà le '.$existing->start_time->format('d/m/Y à H:i').'.');
            }

            foreach ($starts as $start) {
                $course->timeSlots()->create($this->departure($start, $data['capacity']) + ['is_draft' => true]);
            }

            return count($starts);
        }, 3);

        return response()->json(['data' => ['count' => $count]], 201);
    }

    public function publish(Request $request)
    {
        $this->authorizeAdmin($request);
        $data = $request->validate([
            'courseId' => 'required|integer|exists:golf_courses,id',
            'ids' => 'required|array|list|min:1|max:1344',
            'ids.*' => 'required|integer|distinct',
            'authorized' => 'accepted',
        ]);

        $count = DB::transaction(function () use ($data) {
            $course = GolfCourse::whereKey($data['courseId'])->lockForUpdate()->firstOrFail();
            $slots = $course->timeSlots()->whereKey($data['ids'])->where('is_draft', true)->where('status', 'OPEN')
                ->orderBy('id')->lockForUpdate()->get();
            if ($slots->count() !== count($data['ids'])) {
                $this->fail('La sélection a changé. Rechargez le planning, puis sélectionnez à nouveau les brouillons.');
            }
            foreach ($slots as $slot) {
                $this->validateDeparture($course, $slot->start_time);
            }
            $course->timeSlots()->whereKey($data['ids'])->update(['is_draft' => false]);

            return $slots->count();
        }, 3);

        return response()->json(['data' => ['count' => $count]]);
    }

    public function update(Request $request, TimeSlot $slot)
    {
        $this->authorizeAdmin($request);
        $data = $request->validate([
            'date' => 'required|date_format:Y-m-d',
            'time' => 'required|date_format:H:i',
            'capacity' => 'required|integer|between:1,4',
            'closed' => 'required|boolean',
        ]);

        DB::transaction(function () use ($slot, $data) {
            $course = GolfCourse::whereKey($slot->golf_course_id)->lockForUpdate()->firstOrFail();
            $departure = $course->timeSlots()->whereKey($slot->id)->lockForUpdate()->firstOrFail();
            $this->assertNoReservations($departure);
            $start = Carbon::parse($data['date'].' '.$data['time']);

            // Closing an existing departure is allowed even if its date has passed.
            if (! $data['closed'] || ! $start->equalTo($departure->start_time)) {
                $this->validateDeparture($course, $start);
            }
            if ($course->timeSlots()->where('start_time', $start)->whereKeyNot($departure->id)->exists()) {
                $this->fail('Un autre départ existe à cette heure.');
            }
            $duration = (int) $departure->start_time->diffInSeconds($departure->end_time);
            $departure->update([
                'start_time' => $start,
                'end_time' => $start->copy()->addSeconds($duration),
                'max_players' => $data['capacity'],
                'status' => ! $departure->is_draft && $data['closed'] ? 'CLOSED' : 'OPEN',
            ]);
        }, 3);

        return response()->noContent();
    }

    public function destroy(Request $request, TimeSlot $slot)
    {
        $this->authorizeAdmin($request);
        DB::transaction(function () use ($slot) {
            $departure = TimeSlot::whereKey($slot->id)->lockForUpdate()->firstOrFail();
            $this->assertNoReservations($departure);
            $departure->delete();
        }, 3);

        return response()->noContent();
    }

    private function authorizeAdmin(Request $request): void
    {
        abort_unless($request->user()?->isAdmin(), 403);
    }

    private function validateDeparture(GolfCourse $course, Carbon $start): void
    {
        if (! $course->is_active || ! $course->isInBookingWindow($start) || $course->isClosedOn($start)) {
            $this->fail('Départ hors fenêtre de réservation ou parcours fermé le '.$start->format('d/m/Y').'.');
        }
    }

    private function assertNoReservations(TimeSlot $slot): void
    {
        if ($slot->reservations()->exists()) {
            $this->fail('Ce départ possède un historique de réservation et doit être conservé.');
        }
    }

    private function departure(Carbon $start, int $capacity): array
    {
        return [
            'start_time' => $start,
            'end_time' => $start->copy()->addMinutes(10),
            'max_players' => $capacity,
        ];
    }

    private function fail(string $message): never
    {
        throw ValidationException::withMessages(['planning' => $message]);
    }
}
