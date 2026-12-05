<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Attendance;
use App\Models\Lecture;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class MeetingController extends Controller
{
    public function join(Request $request): JsonResponse
    {
        $user = $request->user();
        $code = trim((string) $request->input('meeting_id', ''));
        if ($code === '') {
            return response()->json(['success' => false, 'message' => 'Missing required fields.', 'tutor_email' => null]);
        }

        $lecture = Lecture::with('course.tutor')->where('code', $code)->first();
        $tutorEmail = $lecture?->course?->tutor?->email;

        if (! $lecture || $lecture->status !== 'enabled') {
            $msg = $user->isTutor() ? "Lecture not found or you don't have permission." : "Meeting not found or you don't have access.";

            return response()->json(['success' => false, 'message' => $msg, 'tutor_email' => $tutorEmail]);
        }

        if ($user->isTutor()) {
            if ($lecture->course->tutor_id !== $user->id) {
                return response()->json(['success' => false, 'message' => "Lecture not found or you don't have permission.", 'tutor_email' => $tutorEmail]);
            }

            return response()->json(['success' => true, 'message' => 'Joining the meeting...', 'tutor_email' => $tutorEmail]);
        }

        if (! $lecture->course->isEnrolled($user)) {
            return response()->json(['success' => false, 'message' => "Meeting not found or you don't have access.", 'tutor_email' => $tutorEmail]);
        }

        $attendance = Attendance::firstOrCreate(['lecture_id' => $lecture->id, 'user_id' => $user->id]);
        $message = $attendance->wasRecentlyCreated
            ? 'Joining the meeting... Attendance recorded.'
            : 'Joining the meeting... You are already marked as present.';

        return response()->json(['success' => true, 'message' => $message, 'tutor_email' => $tutorEmail]);
    }

    public function end(Request $request): JsonResponse
    {
        $lecture = Lecture::with('course')->where('code', (string) $request->input('lecture_code'))->first();
        if (! $lecture) {
            return response()->json(['success' => false, 'message' => 'Lecture not found.']);
        }
        if ($lecture->course->tutor_id !== $request->user()->id) {
            return response()->json(['success' => false, 'message' => 'Unauthorized: You are not the owner of this course.']);
        }

        $lecture->update(['status' => 'disabled', 'ended_at' => now()]);

        return response()->json(['success' => true, 'message' => 'Lecture disabled successfully.']);
    }

    public function saveEmotions(Request $request): JsonResponse
    {
        $lectureCode = (string) $request->input('lecture_code', '');
        $emotion = strtolower((string) $request->input('emotion_type', ''));
        if ($lectureCode === '' || $emotion === '') {
            return response()->json(['success' => false, 'message' => 'Missing required fields.']);
        }
        if (! in_array($emotion, Attendance::EMOTIONS, true) || $emotion === 'away') {
            $emotion = 'away'; // unknown emotions count as "away", like before
        }

        $lecture = Lecture::where('code', $lectureCode)->first();
        $attendance = $lecture
            ? Attendance::where('lecture_id', $lecture->id)->where('user_id', $request->user()->id)->first()
            : null;
        if (! $attendance) {
            return response()->json(['success' => false, 'message' => 'Error updating emotion count.']);
        }

        $attendance->increment($emotion.'_count');

        return response()->json(['success' => true, 'message' => 'Emotion count updated successfully.']);
    }
}
