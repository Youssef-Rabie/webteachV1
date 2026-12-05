<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Course;
use App\Models\Quiz;
use App\Models\QuizAnswer;
use App\Models\QuizAttempt;
use App\Models\QuizQuestion;
use Illuminate\Database\UniqueConstraintViolationException;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Validator;
use Illuminate\Support\Str;

class QuizController extends Controller
{
    /** Extra seconds allowed on submit for network delay. */
    private const GRACE_SECONDS = 20;

    public function create(Request $request): JsonResponse
    {
        $data = $request->json()->all();
        $v = Validator::make($data, [
            'quiz_title' => 'required|string|max:255',
            'quiz_courseCode' => 'required|string',
            'quiz_passingPercantage' => 'required|numeric|min:0|max:100',
            'quiz_timeLimit' => 'required|integer|min:1|max:1440',
            'quiz_questions' => 'required|array|min:1',
            'quiz_questions.*.question_title' => 'required|string',
            'quiz_questions.*.points' => 'required|integer|min:0|max:1000',
            'quiz_questions.*.answers' => 'required|array|min:2',
            'quiz_questions.*.answers.*.answer_title' => 'required|string',
            'quiz_questions.*.answers.*.is_correct' => 'required',
        ]);
        if ($v->fails()) {
            return response()->json(['success' => false, 'message' => 'Missing required fields.']);
        }

        $course = Course::where('code', $data['quiz_courseCode'])->where('tutor_id', $request->user()->id)->first();
        if (! $course) {
            return response()->json(['success' => false, 'message' => 'Unauthorized: You are not the admin of this course.']);
        }
        if (Quiz::where('course_id', $course->id)->where('title', $data['quiz_title'])->exists()) {
            return response()->json(['success' => false, 'message' => 'A quiz with this title already exists for this course.']);
        }
        foreach ($data['quiz_questions'] as $q) {
            if (! collect($q['answers'])->contains(fn ($a) => filter_var($a['is_correct'], FILTER_VALIDATE_BOOLEAN))) {
                return response()->json(['success' => false, 'message' => 'Every question needs at least one correct answer.']);
            }
        }

        $quiz = DB::transaction(function () use ($data, $course) {
            $quiz = Quiz::create([
                'course_id' => $course->id,
                'code' => $this->uniqueCode(),
                'title' => $data['quiz_title'],
                'passing_percentage' => (int) $data['quiz_passingPercantage'],
                'total_points' => collect($data['quiz_questions'])->sum('points'),
                'time_limit' => (int) $data['quiz_timeLimit'],
            ]);
            foreach ($data['quiz_questions'] as $q) {
                $question = QuizQuestion::create([
                    'quiz_id' => $quiz->id,
                    'title' => $q['question_title'],
                    'points' => (int) $q['points'],
                ]);
                foreach ($q['answers'] as $a) {
                    QuizAnswer::create([
                        'quiz_question_id' => $question->id,
                        'title' => $a['answer_title'],
                        'is_correct' => filter_var($a['is_correct'], FILTER_VALIDATE_BOOLEAN),
                    ]);
                }
            }

            return $quiz;
        });

        return response()->json(['success' => true, 'message' => 'Quiz created successfully.', 'quiz_code' => $quiz->code]);
    }

    public function attempt(Request $request): JsonResponse
    {
        $user = $request->user();
        $quiz = Quiz::with(['course', 'questions.answers'])->where('code', strtoupper(trim((string) $request->input('quiz_code'))))->first();

        if (! $quiz || ! $quiz->course->isEnrolled($user)) {
            return response()->json(['success' => false, 'message' => 'You are not enrolled in this course or the quiz does not exist.']);
        }
        if ($quiz->questions->isEmpty()) {
            return response()->json(['success' => false, 'message' => 'No questions found for this quiz.']);
        }

        $attempt = QuizAttempt::where('quiz_id', $quiz->id)->where('user_id', $user->id)->first();
        if ($attempt) {
            if ($attempt->completed_at) {
                return response()->json(['success' => false, 'message' => 'You have already attempted this quiz.']);
            }
            $left = $attempt->started_at->copy()->addMinutes($quiz->time_limit)->getTimestamp() - time();
            if ($left <= 0) {
                return response()->json(['success' => false, 'message' => 'Time limit has passed for this quiz.']);
            }
            $timeLeft = (int) floor($left / 60);
        } else {
            try {
                $attempt = QuizAttempt::create([
                    'quiz_id' => $quiz->id,
                    'user_id' => $user->id,
                    'started_at' => now(),
                    'score' => 0,
                ]);
            } catch (UniqueConstraintViolationException) {
                return response()->json(['success' => false, 'message' => 'Failed to start quiz attempt.']);
            }
            $timeLeft = $quiz->time_limit;
        }

        return response()->json([
            'success' => true,
            'quiz_id' => $quiz->id,
            'quiz_title' => $quiz->title,
            'quiz_courseCode' => $quiz->course->code,
            'quiz_passingPercantage' => $quiz->passing_percentage,
            'quiz_totalPoints' => $quiz->total_points,
            'quiz_timeLimit' => $quiz->time_limit,
            // correct answers are never sent to the browser
            'quiz_questions' => $quiz->questions->map(fn ($q) => [
                'question_id' => $q->id,
                'question_title' => $q->title,
                'points' => $q->points,
                'answers' => $q->answers->map(fn ($a) => [
                    'answer_id' => $a->id,
                    'answer_title' => $a->title,
                ])->values(),
            ])->values(),
            'time_left' => $timeLeft,
            'attempt_id' => $attempt->id,
        ]);
    }

    public function submit(Request $request): JsonResponse
    {
        $attempt = QuizAttempt::with('quiz.questions.answers')
            ->where('id', (int) $request->input('attempt_id'))
            ->where('user_id', $request->user()->id)
            ->first();
        if (! $attempt) {
            return response()->json(['success' => false, 'message' => 'Attempt not found.'], 404);
        }
        if ($attempt->completed_at) {
            return response()->json(['success' => false, 'message' => 'This quiz attempt is already completed.'], 400);
        }

        $deadline = $attempt->started_at->copy()->addMinutes($attempt->quiz->time_limit)->getTimestamp() + self::GRACE_SECONDS;
        if (time() > $deadline) {
            return response()->json(['success' => false, 'message' => 'Time limit has passed for this quiz.'], 400);
        }

        $answers = $request->input('answers', []);
        if (is_string($answers)) {
            $answers = json_decode($answers, true) ?: [];
        }

        $score = 0;
        foreach ($attempt->quiz->questions as $question) {
            $picked = (int) ($answers[$question->id] ?? 0);
            if ($question->answers->contains(fn ($a) => $a->id === $picked && $a->is_correct)) {
                $score += $question->points;
            }
        }

        $attempt->update(['score' => $score, 'completed_at' => now()]);

        return response()->json([
            'success' => true,
            'message' => 'Quiz submitted successfully.',
            'score' => $score,
            'total_points' => $attempt->quiz->total_points,
            'quiz_title' => $attempt->quiz->title,
            'attempt_id' => $attempt->id,
            'started_at' => $attempt->started_at->format('Y-m-d H:i:s'),
            'completed_at' => $attempt->completed_at->format('Y-m-d H:i:s'),
        ]);
    }

    private function uniqueCode(): string
    {
        do {
            $code = Str::upper(Str::random(5));
        } while (Quiz::where('code', $code)->exists());

        return $code;
    }
}
