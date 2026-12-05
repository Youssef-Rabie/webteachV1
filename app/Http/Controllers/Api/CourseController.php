<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Course;
use App\Models\Enrollment;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Facades\Validator;

class CourseController extends Controller
{
    public function index(Request $request): JsonResponse
    {
        $user = $request->user();

        $query = $user->isTutor()
            ? Course::where('tutor_id', $user->id)
            : Course::whereIn('id', Enrollment::where('user_id', $user->id)->where('status', 'accepted')->select('course_id'));

        $courses = $query->with('tutor')->orderBy('id')->get()->map->toLegacy()->values();

        return response()->json([
            'success' => true,
            'message' => 'Courses fetched successfully for '.$user->email,
            'courses' => $courses,
        ]);
    }

    public function store(Request $request): JsonResponse
    {
        $user = $request->user();
        if (! $user->isTutor()) {
            return response()->json(['success' => false, 'message' => 'Only tutors can create classes.']);
        }

        $v = Validator::make($request->all(), [
            'class_title' => 'required|string|max:255',
            'class_code' => 'nullable|string|max:255',
        ]);
        if ($v->fails()) {
            return response()->json(['success' => false, 'message' => 'Missing required fields.']);
        }

        // The code is generated on the server unless the tutor typed one.
        $code = trim((string) $request->input('class_code'));
        if ($code === '') {
            do {
                $code = self::generateCode();
            } while (Course::where('code', $code)->exists());
        } elseif (Course::where('code', $code)->exists()) {
            return response()->json(['success' => false, 'message' => 'Course code already exists.']);
        }

        Course::create([
            'tutor_id' => $user->id,
            'code' => $code,
            'title' => $request->input('class_title'),
            'status' => 'enabled',
        ]);

        return response()->json([
            'success' => true,
            'message' => 'Course created. Code: '.$code,
            'course_code' => $code,
        ]);
    }

    public function join(Request $request): JsonResponse
    {
        $user = $request->user();
        $code = (string) $request->input('course_code', '');
        if ($code === '') {
            return response()->json(['success' => false, 'message' => 'Missing required fields.']);
        }

        $course = Course::where('code', $code)->where('status', 'enabled')->first();
        if (! $course) {
            return response()->json(['success' => false, 'message' => "Code is expired or doesn't exist."]);
        }
        if ($course->tutor_id === $user->id) {
            return response()->json(['success' => false, 'message' => 'You teach this course.']);
        }

        $enrollment = Enrollment::firstOrCreate(
            ['course_id' => $course->id, 'user_id' => $user->id],
            ['status' => 'pending']
        );
        if (! $enrollment->wasRecentlyCreated) {
            $msg = match ($enrollment->status) {
                'pending' => 'Your request is waiting for the tutor to accept it.',
                'accepted' => 'You are already in this class.',
                default => 'Already requested.',
            };

            return response()->json(['success' => false, 'message' => $msg]);
        }

        return response()->json([
            'success' => true,
            'message' => 'Join request sent. The tutor has to accept it first.',
        ]);
    }

    public function destroy(Request $request): JsonResponse
    {
        $course = Course::where('id', (int) $request->input('course_id'))
            ->where('tutor_id', $request->user()->id)
            ->first();
        if (! $course) {
            return response()->json(['success' => false, 'message' => 'Error Deleting Course']);
        }

        foreach ($course->files as $file) {
            Storage::disk('public')->delete($file->path);
        }
        $course->delete(); // children are removed by foreign key cascade

        return response()->json(['success' => true, 'message' => 'Course Deleted Successfully']);
    }

    /** Accept or reject a join request. Reject removes the student from the class. */
    public function respond(Request $request): JsonResponse
    {
        $v = Validator::make($request->all(), [
            'enrolment_id' => 'required|integer',
            'action' => 'required|in:accept,reject',
        ]);
        if ($v->fails()) {
            return response()->json(['success' => false, 'message' => 'Missing required fields.']);
        }

        $enrollment = Enrollment::with('course')->find((int) $request->input('enrolment_id'));
        if (! $enrollment || ! $enrollment->course || $enrollment->course->tutor_id !== $request->user()->id) {
            return response()->json(['success' => false, 'message' => 'Not allowed'], 403);
        }

        if ($request->input('action') === 'accept') {
            $enrollment->update(['status' => 'accepted']);

            return response()->json(['success' => true, 'message' => 'Student accepted.']);
        }

        $enrollment->delete();

        return response()->json(['success' => true, 'message' => 'Student removed from the class.']);
    }

    /** Six characters, no I/O/0/1 so they are easy to read out loud. */
    private static function generateCode(): string
    {
        $alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
        $code = '';
        for ($i = 0; $i < 6; $i++) {
            $code .= $alphabet[random_int(0, strlen($alphabet) - 1)];
        }

        return $code;
    }
}
