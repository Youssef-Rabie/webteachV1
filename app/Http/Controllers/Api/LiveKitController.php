<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Lecture;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Http;

/**
 * LiveKit version of the old Twilio controller.
 *
 * token() gives the browser a short lived JWT so it can join the room.
 * end()   closes the room from the server when the tutor ends the lecture.
 */
class LiveKitController extends Controller
{
    public function token(Request $request): JsonResponse
    {
        $user = $request->user();
        $room = (string) $request->query('room', '');
        $lecture = Lecture::with('course')->where('code', $room)->where('status', 'enabled')->first();

        if (! $lecture || ! $lecture->course->canBeAccessedBy($user)) {
            return response()->json(['error' => 'Room not found or no access'], 403);
        }

        $cfg = config('services.livekit');
        if (! $cfg['url'] || ! $cfg['api_key'] || ! $cfg['api_secret']) {
            return response()->json(['error' => 'LiveKit is not configured'], 500);
        }

        // Built on the server so nobody can join as someone else.
        $identity = $user->name.'||'.$user->email;

        $token = self::jwt([
            'exp' => time() + 3600,
            'nbf' => time() - 10,
            'iss' => $cfg['api_key'],
            'sub' => $identity,
            'name' => $user->name,
            'video' => [
                'room' => $room,
                'roomJoin' => true,
                'canPublish' => true,
                'canSubscribe' => true,
                'canPublishData' => true,
            ],
        ], $cfg['api_secret']);

        return response()->json(['token' => $token, 'url' => $cfg['url']]);
    }

    public function end(Request $request): JsonResponse
    {
        $room = (string) $request->query('room', '');
        $lecture = Lecture::with('course')->where('code', $room)->first();

        if (! $lecture || $lecture->course->tutor_id !== $request->user()->id) {
            return response()->json(['error' => 'Not allowed'], 403);
        }

        $cfg = config('services.livekit');
        if (! $cfg['url'] || ! $cfg['api_key'] || ! $cfg['api_secret']) {
            return response()->json(['error' => 'LiveKit is not configured'], 500);
        }

        $adminToken = self::jwt([
            'exp' => time() + 60,
            'iss' => $cfg['api_key'],
            'sub' => 'server',
            'video' => ['roomAdmin' => true, 'room' => $room],
        ], $cfg['api_secret']);

        $httpUrl = preg_replace('#^ws#', 'http', rtrim($cfg['url'], '/'));

        $response = Http::withToken($adminToken)
            ->acceptJson()
            ->post($httpUrl.'/twirp/livekit.RoomService/DeleteRoom', ['room' => $room]);

        return $response->successful()
            ? response()->json(['status' => 'completed'])
            : response()->json($response->json() ?? ['error' => 'LiveKit error'], 502);
    }

    /** Minimal HS256 JWT, so no extra package is needed. */
    private static function jwt(array $payload, string $secret): string
    {
        $header = ['alg' => 'HS256', 'typ' => 'JWT'];
        $b64 = static fn (string $s): string => rtrim(strtr(base64_encode($s), '+/', '-_'), '=');
        $segments = $b64(json_encode($header)).'.'.$b64(json_encode($payload));
        $signature = hash_hmac('sha256', $segments, $secret, true);

        return $segments.'.'.$b64($signature);
    }
}
