<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\AuditEvent;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class AuditController extends Controller
{
    public function index(Request $request): JsonResponse
    {
        abort_unless($request->user()->isAdmin() && $request->user()->status === 'ACTIVE', 403);

        $request->validate(['page' => 'sometimes|integer|min:1']);

        return response()->json(AuditEvent::query()
            ->select(['id', 'action', 'actor_id', 'subject_type', 'subject_id', 'created_at', 'metadata'])
            ->latest('id')
            ->paginate(25)
            ->through(function (AuditEvent $event): array {
                $row = $event->makeHidden('metadata')->toArray();
                if (in_array($event->action, ['registration.late_add', 'competition.late_add', 'registration.fee_waived'], true)) {
                    $row['reason'] = $event->metadata['reason'] ?? null;
                }
                if ($event->action === 'guest.merge') {
                    $row['guestMerge'] = [
                        'playerId' => $event->metadata['playerId'],
                        'registrationCount' => $event->metadata['registrationCount'],
                    ];
                }
                if ($event->action === 'scoring.scorekeeper_assigned') {
                    $row['scoringAssignment'] = [
                        'groupId' => $event->metadata['groupId'],
                        'before' => $event->metadata['before'],
                        'after' => $event->metadata['after'],
                    ];
                }
                if ($event->action === 'scoring.score_corrected') {
                    $row['scoreCorrection'] = [
                        'before' => $event->metadata['before']['strokes'],
                        'after' => $event->metadata['after']['strokes'],
                    ];
                }

                return $row;
            }));
    }
}
