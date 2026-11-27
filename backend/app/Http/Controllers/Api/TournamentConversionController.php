<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Tournament;
use App\Services\RegistrationService;
use App\Services\TournamentConversionService;
use App\Traits\ApiResponseTrait;
use Illuminate\Http\Request;

class TournamentConversionController extends Controller
{
    use ApiResponseTrait;

    public function preview(Request $request, int $id, TournamentConversionService $conversion)
    {
        RegistrationService::assertAdmin($request->user());

        return $this->successResponse($conversion->preview(Tournament::findOrFail($id)));
    }

    public function convert(Request $request, int $id, TournamentConversionService $conversion)
    {
        RegistrationService::assertAdmin($request->user());
        $data = $request->validate([
            'confirmed' => 'required|accepted',
            'endsAt' => 'nullable|date_format:Y-m-d\TH:i',
            'conditions' => 'required|string|max:12000',
        ], [
            'confirmed.accepted' => 'Confirmez la conversion.',
            'conditions.required' => 'Précisez les conditions de participation.',
            'endsAt.date_format' => 'Indiquez une date et une heure de fin valides.',
        ]);

        return $this->successResponse($conversion->convert($id, $request->user(), $data), 'Conversion réussie.');
    }
}
