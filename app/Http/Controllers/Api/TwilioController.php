<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Lecture;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Http;
use Twilio\Jwt\AccessToken;
use Twilio\Jwt\Grants\VideoGrant;

class TwilioController extends Controller
{
    public function token(Request $request): JsonResponse
    {
        $user = $request->user();
        $room = (string) $request->query('room', '');
        $lecture = Lecture::with('course')->where('code', $room)->where('status', 'enabled')->first();

        if (! $lecture || ! $lecture->course->canBeAccessedBy($user)) {
            return response()->json(['error' => 'Room not found or no access'], 403);
        }
        $cfg = config('services.twilio');
        if (! $cfg['account_sid'] || ! $cfg['api_key'] || ! $cfg['api_secret']) {
            return response()->json(['error' => 'Twilio is not configured'], 500);
        }

        // The identity is built on the server so nobody can join as someone else.
        $identity = $user->name.'||'.$user->email;

        $token = new AccessToken($cfg['account_sid'], $cfg['api_key'], $cfg['api_secret'], 3600, $identity);
        $grant = new VideoGrant;
        $grant->setRoom($room);
        $token->addGrant($grant);

        return response()->json(['token' => $token->toJWT()]);
    }

    public function end(Request $request): JsonResponse
    {
        $room = (string) $request->query('room', '');
        $lecture = Lecture::with('course')->where('code', $room)->first();

        if (! $lecture || $lecture->course->tutor_id !== $request->user()->id) {
            return response()->json(['error' => 'Not allowed'], 403);
        }
        $cfg = config('services.twilio');
        if (! $cfg['account_sid'] || ! $cfg['auth_token']) {
            return response()->json(['error' => 'Twilio is not configured'], 500);
        }

        $response = Http::asForm()
            ->withBasicAuth($cfg['account_sid'], $cfg['auth_token'])
            ->post('https://video.twilio.com/v1/Rooms/'.rawurlencode($room), ['Status' => 'completed']);

        return $response->successful()
            ? response()->json(['status' => 'completed'])
            : response()->json($response->json() ?? ['error' => 'Twilio error'], 502);
    }
}
