<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Services\TestDataService;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rule;

class TestDataController extends Controller
{
    public function index(Request $request, TestDataService $service)
    {
        $this->authorizeAdmin($request);
        $filters = $request->validate([
            'type' => ['nullable', Rule::in(TestDataService::TYPES)],
            'page' => 'sometimes|integer|min:1',
        ]);
        $page = DB::table('test_data_markers')->when($filters['type'] ?? null, fn ($query, $type) => $query->where('type', $type))
            ->latest('id')->paginate(25)->through(fn ($marker) => $service->describe(
                $marker->type, $marker->record_id, $service->record($marker->type, $marker->record_id),
            ) + ['markerId' => $marker->id, 'markedAt' => $marker->created_at]);

        return response()->json(['data' => $page, 'types' => TestDataService::TYPES]);
    }

    public function inspect(Request $request, TestDataService $service)
    {
        $this->authorizeAdmin($request);
        $data = $this->recordInput($request);
        $row = $service->record($data['type'], $data['id']);
        abort_unless($row, 404, 'Enregistrement introuvable.');
        abort_if($service->protected($data['type'], $data['id'], $row), 409, 'Ce compte est protégé.');

        return response()->json(['data' => $service->describe($data['type'], $data['id'], $row)]);
    }

    public function mark(Request $request, TestDataService $service)
    {
        $this->authorizeAdmin($request);
        $data = $this->recordInput($request) + $request->validate(['confirmedTest' => 'required|accepted']);
        DB::transaction(function () use ($data, $request, $service) {
            $row = $service->record($data['type'], $data['id'], true);
            abort_unless($row, 404, 'Enregistrement introuvable.');
            abort_if($service->protected($data['type'], $data['id'], $row), 409, 'Ce compte est protégé.');
            $service->mark($request->user(), $data['type'], $data['id'], $row);
        }, 3);

        return response()->json(['message' => 'Marquage TEST enregistré.'], 201);
    }

    public function unmark(Request $request, int $id, TestDataService $service)
    {
        $this->authorizeAdmin($request);
        DB::transaction(function () use ($request, $id, $service) {
            $marker = DB::table('test_data_markers')->where('id', $id)->lockForUpdate()->first();
            abort_unless($marker, 404, 'Marquage introuvable.');
            $service->audit($request->user(), 'test_data.unmarked', $marker->type, $marker->record_id);
            DB::table('test_data_markers')->where('id', $id)->delete();
        }, 3);

        return response()->json(['message' => 'Marquage TEST retiré.']);
    }

    public function preview(Request $request, TestDataService $service)
    {
        $this->authorizeAdmin($request);
        $data = $request->validate($this->selectionRules());
        $plan = $service->plan($request->user(), $data['markers']);
        unset($plan['order']);

        return response()->json(['data' => $plan]);
    }

    public function destroy(Request $request, TestDataService $service)
    {
        $this->authorizeAdmin($request);
        $data = $request->validate($this->selectionRules() + ['token' => 'required|string|size:64', 'confirmed' => 'required|accepted']);

        return response()->json(['deleted' => $service->delete($request->user(), $data['markers'], $data['token'])]);
    }

    private function authorizeAdmin(Request $request): void
    {
        abort_unless($request->user()->isAdmin() && $request->user()->status === 'ACTIVE', 403);
    }

    private function recordInput(Request $request): array
    {
        return $request->validate(['type' => ['required', Rule::in(TestDataService::TYPES)], 'id' => 'required|integer|min:1']);
    }

    private function selectionRules(): array
    {
        return ['markers' => 'required|array|list|min:1|max:50', 'markers.*' => 'required|integer|min:1|distinct'];
    }
}
