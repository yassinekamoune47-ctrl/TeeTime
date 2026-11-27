<?php

namespace App\Http\Requests;

use Illuminate\Foundation\Http\FormRequest;

class StoreHoleScoreRequest extends FormRequest
{
    public function authorize(): bool
    {
        return $this->user()->can('enter-scores');
    }

    public function rules(): array
    {
        return ['strokes' => 'required|integer|between:1,65535'];
    }
}
