<?php

namespace App\Http\Requests;

use Illuminate\Foundation\Http\FormRequest;

class PublishScoringRequest extends FormRequest
{
    public function authorize(): bool
    {
        return $this->user()->can('manage-scoring');
    }

    public function rules(): array
    {
        return ['note' => 'sometimes|nullable|string|max:500'];
    }
}
