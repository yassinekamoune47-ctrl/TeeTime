<?php

namespace App\Http\Requests;

class UpdateHoleScoreRequest extends StoreHoleScoreRequest
{
    public function rules(): array
    {
        return parent::rules() + ['version' => 'required|integer|between:1,4294967295'];
    }
}
