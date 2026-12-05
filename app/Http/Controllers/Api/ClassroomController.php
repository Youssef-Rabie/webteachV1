<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Attendance;
use App\Models\Course;
use App\Models\CourseFile;
use App\Models\Lecture;
use App\Models\Quiz;
use App\Models\QuizAttempt;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Facades\Validator;
use Illuminate\Support\Str;

class ClassroomController extends Controller
{
    public function data(Request $request): JsonResponse
    {
        $user = $request->user();
        $course = Course::with('tutor')->where('code', (string) $request->input('course_code'))->first();

        if (! $course) {
            return response()->json(['success' => false, 'message' => 'No course found with that code', 'data' => []]);
        }
        if (! $course->canBeAccessedBy($user)) {
            $pending = $course->enrollments()
                ->where('user_id', $user->id)->where('status', 'pending')->exists();

            return response()->json([
                'success' => false,
                'message' => $pending
                    ? 'Your join request is still waiting for the tutor to accept it.'
                    : 'You do not have access to this course.',
                'data' => [],
            ], 403);
        }
        $isTutor = $course->tutor_id === $user->id;

        // Enrolments (a student only sees their own row)
        $enrollments = $course->enrollments()->with('user')
            ->when(! $isTutor, fn ($q) => $q->where('user_id', $user->id))
            ->get();

        $lectureIds = $course->lectures()->pluck('id');
        $attendanceCounts = Attendance::whereIn('lecture_id', $lectureIds)
            ->selectRaw('user_id, count(*) as c')->groupBy('user_id')->pluck('c', 'user_id');

        $attemptsByUser = QuizAttempt::whereIn('quiz_id', $course->quizzes()->select('id'))
            ->with('quiz')->get()->groupBy('user_id');

        $enrolData = $enrollments->map(function ($e) use ($attendanceCounts, $attemptsByUser) {
            return [
                'enrolment_id' => $e->id,
                'enrolment_userEmail' => $e->user->email,
                'enrolment_courseId' => (string) $e->course_id,
                'enrolment_status' => $e->status,
                'enrolment_dateCreated' => Course::legacyDate($e->created_at),
                'user_name' => $e->user->name,
                'user_email' => $e->user->email,
                'attendance_count' => (string) ($attendanceCounts[$e->user_id] ?? 0),
                'quiz_attempts' => ($attemptsByUser[$e->user_id] ?? collect())->map(fn ($a) => [
                    'quiz_id' => $a->quiz_id,
                    'quiz_title' => $a->quiz->title,
                    'score' => (int) $a->score,
                    'total_points' => (int) $a->quiz->total_points,
                    'passing_percentage' => (int) $a->quiz->passing_percentage,
                    'completed_at' => $a->completed_at?->format('Y-m-d H:i:s'),
                ])->values(),
            ];
        })->values();

        // Lectures with emotion stats
        $lectures = $course->lectures()->with('attendances')->orderBy('id')->get()->map(function (Lecture $l) {
            $focused = $away = $happy = $other = 0;
            foreach ($l->attendances as $att) {
                match ($att->dominantEmotion()) {
                    'focused' => $focused++,
                    'away' => $away++,
                    'happy' => $happy++,
                    default => $other++,
                };
            }

            return [
                'lecture_id' => $l->id,
                'lecture_code' => $l->code,
                'lecture_courseCode' => $l->course->code ?? null,
                'lecture_status' => $l->status,
                'lecture_dateCreated' => Course::legacyDate($l->created_at),
                'lecture_dateEnded' => $l->ended_at ? Course::legacyDate($l->ended_at) : '',
                'lecture_title' => $l->title,
                'focused_students' => $focused,
                'away_students' => $away,
                'happy_students' => $happy,
                'other_emotion_students' => $other,
            ];
        })->values();

        $files = $course->files()->orderBy('id')->get()->map(fn (CourseFile $f) => [
            'file_id' => $f->id,
            'file_courseCode' => $course->code,
            'file_path' => $f->url(),
            'file_title' => $f->title,
            'file_subTitle' => (string) $f->subtitle,
            'file_dateCreated' => Course::legacyDate($f->created_at),
        ])->values();

        $myAttempts = $isTutor ? collect() : QuizAttempt::where('user_id', $user->id)->get()->keyBy('quiz_id');
        $quizzes = $course->quizzes()->orderBy('id')->get()->map(function (Quiz $q) use ($isTutor, $myAttempts, $course) {
            $row = [
                'quiz_id' => $q->id,
                'quiz_title' => $q->title,
                'quiz_courseCode' => $course->code,
                'quiz_code' => $q->code,
                'quiz_passingPercantage' => $q->passing_percentage,
                'quiz_totalPoints' => $q->total_points,
                'quiz_timeLimit' => $q->time_limit,
                'quiz_createdAt' => Course::legacyDate($q->created_at),
            ];
            if (! $isTutor) {
                $attempt = $myAttempts->get($q->id);
                $row['attempted'] = $attempt ? 'yes' : 'no';
                $row['score'] = $attempt ? (int) $attempt->score : 0;
            }

            return $row;
        })->values();

        return response()->json([
            'success' => true,
            'message' => 'Course data fetched successfully',
            'data' => [
                'course' => $course->toLegacy(),
                'enrolments' => $enrolData,
                'lectures' => $lectures,
                'files' => $files,
                'quizzes' => $quizzes,
            ],
        ]);
    }

    public function addFile(Request $request): JsonResponse
    {
        $v = Validator::make($request->all(), [
            'file_courseCode' => 'required|string',
            'file_title' => 'required|string|max:255',
            'file_subTitle' => 'nullable|string|max:1000',
            'uploaded_file' => 'required|file|max:51200|mimes:pdf,doc,docx,ppt,pptx,xls,xlsx,txt,csv,zip,rar,jpg,jpeg,png,gif,webp,mp3,mp4,mov,webm',
        ]);
        if ($v->fails()) {
            return response()->json(['success' => false, 'message' => $v->errors()->first()]);
        }

        $course = Course::where('code', $request->input('file_courseCode'))
            ->where('tutor_id', $request->user()->id)->first();
        if (! $course) {
            return response()->json(['success' => false, 'message' => 'Unauthorized: You are not the course admin']);
        }

        $upload = $request->file('uploaded_file');
        $name = Str::slug($request->input('file_title')) ?: 'file';
        $path = $upload->storeAs(
            'course_files/'.$course->id,
            $name.'-'.Str::random(8).'.'.$upload->guessExtension(),
            'public'
        );

        CourseFile::create([
            'course_id' => $course->id,
            'path' => $path,
            'title' => $request->input('file_title'),
            'subtitle' => $request->input('file_subTitle', ''),
        ]);

        return response()->json([
            'success' => true,
            'message' => 'File uploaded and data inserted successfully',
            'mime_type' => $upload->getMimeType(),
            'saved_as' => basename($path),
        ]);
    }

    public function deleteFile(Request $request): JsonResponse
    {
        $file = CourseFile::with('course')->find((int) $request->input('file_id'));
        if (! $file) {
            return response()->json(['success' => false, 'message' => 'File not found']);
        }
        if ($file->course->tutor_id !== $request->user()->id) {
            return response()->json(['success' => false, 'message' => 'Unauthorized: You are not the course admin']);
        }

        Storage::disk('public')->delete($file->path);
        $file->delete();

        return response()->json(['success' => true, 'message' => 'File deleted successfully']);
    }

    public function createMeeting(Request $request): JsonResponse
    {
        $user = $request->user();
        $v = Validator::make($request->all(), [
            'meeting_id' => 'required|string|max:200',
            'meeting_title' => 'required|string|max:255',
            'course_code' => 'required|string',
        ]);
        if ($v->fails()) {
            return response()->json(['success' => false, 'message' => 'Missing required fields.']);
        }
        if (! $user->isTutor()) {
            return response()->json(['success' => false, 'message' => 'Only tutors can create lectures.']);
        }

        $course = Course::where('code', $request->input('course_code'))->where('tutor_id', $user->id)->first();
        if (! $course) {
            return response()->json(['success' => false, 'message' => 'Course not found or you are not the admin of this course.']);
        }

        $code = trim($request->input('meeting_id'));
        while (Lecture::where('code', $code)->exists()) {
            $code = trim($request->input('meeting_id')).'-'.random_int(100, 999);
        }

        Lecture::create([
            'course_id' => $course->id,
            'code' => $code,
            'title' => $request->input('meeting_title'),
            'status' => 'enabled',
        ]);

        return response()->json(['success' => true, 'message' => 'Lecture created successfully.', 'lecture_code' => $code]);
    }

    public function deleteQuiz(Request $request): JsonResponse
    {
        $quiz = Quiz::with('course')->find((int) $request->input('quiz_id'));
        if (! $quiz || $quiz->course->tutor_id !== $request->user()->id) {
            return response()->json(['success' => false, 'message' => 'Unauthorized: You are not the admin of this course.']);
        }
        $quiz->delete(); // questions, answers and attempts cascade

        return response()->json(['success' => true, 'message' => 'Quiz deleted successfully.']);
    }
}
