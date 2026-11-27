<?php

namespace App\Http\Requests;

use App\Services\ScoringConfigurationService;
use Illuminate\Foundation\Http\FormRequest;

class StoreScoringConfigRequest extends FormRequest
{
    public function authorize(): bool
    {
        return $this->user()->can('manage-scoring');
    }

    public function rules(): array
    {
        return [
            'golfCourseId' => 'required|integer|min:1|exists:golf_courses,id',
        ] + self::holeRules();
    }

    public static function holeRules(): array
    {
        $holes = ScoringConfigurationService::HOLES;

        return [
            'holes' => 'required|array|list|size:'.$holes,
            'holes.*' => 'required|array:holeNumber,par',
            'holes.*.holeNumber' => 'required|integer|min:1|max:'.$holes.'|distinct',
            'holes.*.par' => 'required|integer|between:1,65535',
        ];
    }
}
