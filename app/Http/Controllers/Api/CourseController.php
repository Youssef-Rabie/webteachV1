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
            'class_code' => 'required|string|max:255',
        ]);
        if ($v->fails()) {
            return response()->json(['success' => false, 'message' => 'Missing required fields.']);
        }

        if (Course::where('code', $request->input('class_code'))->exists()) {
            return response()->json(['success' => false, 'message' => 'Course code already exists.']);
        }

        Course::create([
            'tutor_id' => $user->id,
            'code' => $request->input('class_code'),
            'title' => $request->input('class_title'),
            'status' => 'enabled',
        ]);

        return response()->json(['success' => true, 'message' => 'Course created successfully.']);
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
            ['status' => 'accepted']
        );
        if (! $enrollment->wasRecentlyCreated) {
            return response()->json(['success' => false, 'message' => 'Already requested.']);
        }

        return response()->json(['success' => true, 'message' => 'Joined the class successfully.']);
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
}
