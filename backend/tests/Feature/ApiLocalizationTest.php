<?php

namespace Tests\Feature;

use App\Traits\ApiResponseTrait;
use Illuminate\Http\JsonResponse;
use Tests\TestCase;

class ApiLocalizationTest extends TestCase
{
    public function test_response_defaults_are_french_and_explicit_messages_follow_the_locale(): void
    {
        $responses = new class
        {
            use ApiResponseTrait;

            public function success(?string $message = null): JsonResponse
            {
                return $message === null ? $this->successResponse() : $this->successResponse(null, $message);
            }

            public function page(): JsonResponse
            {
                return $this->paginatedResponse([1], 2, 0, 1);
            }

            public function missingNotification(): JsonResponse
            {
                return $this->errorResponse('Notification not found', 404);
            }
        };

        app()->setLocale('fr');
        $this->assertSame('Succès', $responses->success()->getData()->message);
        $page = $responses->page()->getData();
        $this->assertSame('Succès', $page->message);
        $this->assertFalse($page->data->last);
        $this->assertSame('Réservations chargées.', $responses->success('Reservations retrieved successfully')->getData()->message);
        $this->assertSame(404, $responses->missingNotification()->getStatusCode());
        $this->assertSame('Notification introuvable.', $responses->missingNotification()->getData()->message);

        app()->setLocale('en');
        $this->assertSame('Reservations retrieved successfully', $responses->success('Reservations retrieved successfully')->getData()->message);
    }
}
