<?php

namespace App\Http\Controllers;

use App\Models\User;
use App\Services\LeCercleService;
use Illuminate\Http\Request;
use Illuminate\Http\Response;

class LeCercleUnsubscribeController extends Controller
{
    public function __invoke(Request $request, int $user, string $version, LeCercleService $cercle): Response
    {
        if (! $request->hasValidSignature()) {
            return $this->page('invalid', 403);
        }

        $account = User::find($user);
        if (! $account || ! $account->le_cercle_subscribed_at
            || ! hash_equals($cercle->subscriptionVersion($account), $version)) {
            return $this->page('inactive');
        }

        if ($request->isMethod('GET')) {
            return $this->page('confirm');
        }

        $updated = User::whereKey($account->id)->where('email', $account->email)
            ->where('le_cercle_subscribed_at', $account->getRawOriginal('le_cercle_subscribed_at'))
            ->update(['le_cercle_subscribed_at' => null]);

        return $this->page($updated ? 'success' : 'inactive');
    }

    private function page(string $state, int $status = 200): Response
    {
        return response()->view('le-cercle.unsubscribe', ['state' => $state], $status)
            ->header('Cache-Control', 'no-store')
            ->header('Referrer-Policy', 'no-referrer');
    }
}
