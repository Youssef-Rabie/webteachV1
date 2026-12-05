<?php

use App\Http\Controllers\Api\AuthController;
use App\Http\Controllers\Api\ClassroomController;
use App\Http\Controllers\Api\CourseController;
use App\Http\Controllers\Api\LiveKitController;
use App\Http\Controllers\Api\MeetingController;
use App\Http\Controllers\Api\QuizController;
use App\Http\Controllers\Api\TwilioController;
use Illuminate\Support\Facades\Route;

/*
| JSON API used by the front end in /public. URLs keep the old names without ".php"
| (for example /api/auth/login). They use the normal web session (cookie), so the user
| is always the logged in user and never an e-mail sent by the browser.
*/
Route::prefix('api')->group(function () {
    Route::post('auth/login', [AuthController::class, 'login'])->middleware('throttle:10,1');
    Route::post('auth/register', [AuthController::class, 'register'])->middleware('throttle:10,1');
    Route::post('auth/verify_email', [AuthController::class, 'verify'])->middleware('throttle:20,1');
    Route::post('auth/resend_code', [AuthController::class, 'resendCode'])->middleware('throttle:5,1');

    Route::middleware('auth')->group(function () {
        Route::post('auth/logout', [AuthController::class, 'logout']);

        Route::post('classes/fetch_classes', [CourseController::class, 'index']);
        Route::post('classes/create_class', [CourseController::class, 'store']);
        Route::post('classes/join_class', [CourseController::class, 'join']);
        Route::post('classes/delete_class', [CourseController::class, 'destroy']);
        Route::post('classes/respond_enrolment', [CourseController::class, 'respond']);

        Route::post('classroom/fetch_class_data', [ClassroomController::class, 'data']);
        Route::post('classroom/add_file', [ClassroomController::class, 'addFile']);
        Route::post('classroom/delete_file', [ClassroomController::class, 'deleteFile']);
        Route::post('classroom/create_meeting', [ClassroomController::class, 'createMeeting']);
        Route::post('classroom/delete_quiz', [ClassroomController::class, 'deleteQuiz']);

        Route::post('exam/create_quiz', [QuizController::class, 'create']);
        Route::post('exam/attempt_quiz', [QuizController::class, 'attempt']);
        Route::post('exam/submit_quiz', [QuizController::class, 'submit']);

        Route::post('meetingroom/join_meeting', [MeetingController::class, 'join']);
        Route::post('meetingroom/end_meeting', [MeetingController::class, 'end']);
        Route::post('meetingroom/save_emotions', [MeetingController::class, 'saveEmotions']);

        Route::get('twilio/token', [TwilioController::class, 'token']);
        Route::get('twilio/end', [TwilioController::class, 'end']);

        Route::get('livekit/token', [LiveKitController::class, 'token']);
        Route::get('livekit/end', [LiveKitController::class, 'end']);
    });
});

Route::redirect('/', '/welcome/index.html');

// Serve the static pages (public/<folder>/index.html) when the server only runs PHP (php artisan serve).
Route::get('{path}', function (string $path) {
    $path = trim($path, '/');
    $dir = realpath(public_path($path));
    $root = realpath(public_path());
    if ($dir && $root && str_starts_with($dir, $root) && is_file($dir.'/index.html')) {
        if (! str_ends_with((string) parse_url(request()->getRequestUri(), PHP_URL_PATH), '/')) {
            return redirect('/'.$path.'/');
        }

        return response()->file($dir.'/index.html');
    }
    abort(404);
})->where('path', '^(?!api/).+');
