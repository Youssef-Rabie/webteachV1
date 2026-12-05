<?php

namespace Tests\Feature;

use App\Models\Course;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;
use Tests\TestCase;

class WebTeachApiTest extends TestCase
{
    use RefreshDatabase;

    private function tutor(string $email = 'tutor@test.com'): User
    {
        return User::create(['name' => 'Tutor', 'email' => $email, 'password' => 'secret12', 'type' => 'tutor']);
    }

    private function student(string $email = 'stu@test.com'): User
    {
        return User::create(['name' => 'Student', 'email' => $email, 'password' => 'secret12', 'type' => 'student']);
    }

    public function test_register_login_logout(): void
    {
        $r = $this->postJson('/api/auth/register', [
            'user_name' => 'Ali', 'user_email' => 'ali@test.com', 'user_password' => 'secret12',
            'user_type' => 'student', 'user_date' => '2000-01-01',
        ])->assertOk()->assertJson(['success' => true]);
        $this->assertNotNull($r->json('user_id'));
        $this->assertAuthenticated();

        $this->postJson('/api/auth/register', [
            'user_name' => 'Ali', 'user_email' => 'ali@test.com', 'user_password' => 'secret12',
            'user_type' => 'student', 'user_date' => '2000-01-01',
        ])->assertJson(['success' => false, 'message' => 'Email already registered.']);

        $this->postJson('/api/auth/logout')->assertOk();
        $this->assertGuest();

        $this->postJson('/api/auth/login', ['email' => 'ali@test.com', 'password' => 'wrong'])
            ->assertJson(['success' => false]);
        $this->postJson('/api/auth/login', ['email' => 'ali@test.com', 'password' => 'secret12'])
            ->assertJson(['success' => true, 'user_name' => 'Ali', 'user_type' => 'student']);
    }

    public function test_register_rejects_bad_type(): void
    {
        $this->postJson('/api/auth/register', [
            'user_name' => 'X', 'user_email' => 'x@test.com', 'user_password' => 'secret12',
            'user_type' => 'admin', 'user_date' => '2000-01-01',
        ])->assertJson(['success' => false]);
        $this->assertDatabaseMissing('users', ['email' => 'x@test.com']);
    }

    public function test_api_requires_login(): void
    {
        $this->post('/api/classes/fetch_classes')->assertStatus(401)->assertJson(['success' => false]);
    }

    public function test_courses_join_and_permissions(): void
    {
        $tutor = $this->tutor();
        $student = $this->student();
        $other = $this->student('other@test.com');

        $this->actingAs($student)->postJson('/api/classes/create_class', ['class_title' => 'T', 'class_code' => 'C1'])
            ->assertJson(['success' => false]);

        $this->actingAs($tutor)->postJson('/api/classes/create_class', ['class_title' => 'Math', 'class_code' => 'M1'])
            ->assertJson(['success' => true]);
        $this->postJson('/api/classes/create_class', ['class_title' => 'Math2', 'class_code' => 'M1'])
            ->assertJson(['success' => false, 'message' => 'Course code already exists.']);

        $this->actingAs($tutor)->postJson('/api/classes/fetch_classes')
            ->assertJsonPath('courses.0.course_code', 'M1')
            ->assertJsonPath('courses.0.course_adminEmail', 'tutor@test.com');

        $this->actingAs($student)->postJson('/api/classes/join_class', ['course_code' => 'nope'])
            ->assertJson(['success' => false]);
        $this->postJson('/api/classes/join_class', ['course_code' => 'M1'])->assertJson(['success' => true]);
        $this->postJson('/api/classes/join_class', ['course_code' => 'M1'])
            ->assertJson(['success' => false, 'message' => 'Already requested.']);
        $this->postJson('/api/classes/fetch_classes')->assertJsonCount(1, 'courses');

        // a user who is not in the course cannot read it
        $this->actingAs($other)->postJson('/api/classroom/fetch_class_data', ['course_code' => 'M1'])->assertStatus(403);
        // a student cannot delete the course; the tutor can
        $id = Course::first()->id;
        $this->actingAs($student)->postJson('/api/classes/delete_class', ['course_id' => $id])->assertJson(['success' => false]);
        $this->actingAs($tutor)->postJson('/api/classes/delete_class', ['course_id' => $id])->assertJson(['success' => true]);
        $this->assertDatabaseCount('courses', 0);
        $this->assertDatabaseCount('enrollments', 0); // cascade
    }

    public function test_meeting_attendance_and_class_data(): void
    {
        $tutor = $this->tutor();
        $student = $this->student();
        $outsider = $this->student('out@test.com');
        $course = Course::create(['tutor_id' => $tutor->id, 'code' => 'M1', 'title' => 'Math']);
        $this->actingAs($student)->postJson('/api/classes/join_class', ['course_code' => 'M1'])->assertJson(['success' => true]);

        $this->actingAs($student)->postJson('/api/classroom/create_meeting', [
            'meeting_id' => 'room1', 'meeting_title' => 'L1', 'course_code' => 'M1',
        ])->assertJson(['success' => false]);

        $this->actingAs($tutor)->postJson('/api/classroom/create_meeting', [
            'meeting_id' => 'room1', 'meeting_title' => 'L1', 'course_code' => 'M1',
        ])->assertJson(['success' => true, 'lecture_code' => 'room1']);
        // duplicate code gets a suffix
        $dup = $this->postJson('/api/classroom/create_meeting', [
            'meeting_id' => 'room1', 'meeting_title' => 'L2', 'course_code' => 'M1',
        ])->json('lecture_code');
        $this->assertStringStartsWith('room1-', $dup);

        $this->actingAs($outsider)->postJson('/api/meetingroom/join_meeting', ['meeting_id' => 'room1'])
            ->assertJson(['success' => false]);
        $this->actingAs($student)->postJson('/api/meetingroom/join_meeting', ['meeting_id' => 'room1'])
            ->assertJson(['success' => true, 'tutor_email' => 'tutor@test.com']);
        $this->postJson('/api/meetingroom/join_meeting', ['meeting_id' => 'room1'])
            ->assertJsonPath('message', 'Joining the meeting... You are already marked as present.');
        $this->assertDatabaseCount('attendances', 1);

        foreach (['focused', 'focused', 'happy', 'bogus'] as $e) {
            $this->postJson('/api/meetingroom/save_emotions', ['lecture_code' => 'room1', 'emotion_type' => $e])
                ->assertJson(['success' => true]);
        }
        $this->assertDatabaseHas('attendances', ['focused_count' => 2, 'happy_count' => 1, 'away_count' => 1]);

        // students cannot end a meeting
        $this->postJson('/api/meetingroom/end_meeting', ['lecture_code' => 'room1'])->assertJson(['success' => false]);
        $this->actingAs($tutor)->postJson('/api/meetingroom/end_meeting', ['lecture_code' => 'room1'])->assertJson(['success' => true]);
        $this->actingAs($student)->postJson('/api/meetingroom/join_meeting', ['meeting_id' => 'room1'])
            ->assertJson(['success' => false]);

        $data = $this->actingAs($tutor)->postJson('/api/classroom/fetch_class_data', ['course_code' => 'M1', 'user_email' => 'x'])
            ->assertOk()->json('data');
        $this->assertSame('M1', $data['course']['course_code']);
        $this->assertCount(1, $data['enrolments']);
        $this->assertSame('1', $data['enrolments'][0]['attendance_count']);
        $first = collect($data['lectures'])->firstWhere('lecture_code', 'room1');
        $this->assertSame(1, $first['focused_students']);
        $this->assertSame('disabled', $first['lecture_status']);
    }

    public function test_files(): void
    {
        Storage::fake('public');
        $tutor = $this->tutor();
        $student = $this->student();
        Course::create(['tutor_id' => $tutor->id, 'code' => 'M1', 'title' => 'Math']);
        $this->actingAs($student)->postJson('/api/classes/join_class', ['course_code' => 'M1']);

        $payload = fn ($file) => [
            'file_courseCode' => 'M1', 'file_title' => 'Notes', 'file_subTitle' => 'week 1', 'uploaded_file' => $file,
        ];

        $this->actingAs($student)->post('/api/classroom/add_file', $payload(UploadedFile::fake()->create('a.pdf', 10, 'application/pdf')),
            ['Accept' => 'application/json'])->assertJson(['success' => false]);
        $this->actingAs($tutor)->post('/api/classroom/add_file', $payload(UploadedFile::fake()->create('evil.php', 1, 'text/x-php')),
            ['Accept' => 'application/json'])->assertJson(['success' => false]);
        $this->post('/api/classroom/add_file', $payload(UploadedFile::fake()->create('a.pdf', 10, 'application/pdf')),
            ['Accept' => 'application/json'])->assertJson(['success' => true]);

        $files = $this->postJson('/api/classroom/fetch_class_data', ['course_code' => 'M1'])->json('data.files');
        $this->assertCount(1, $files);
        $this->assertStringContainsString('/storage/course_files/', $files[0]['file_path']);
        Storage::disk('public')->assertExists(\App\Models\CourseFile::first()->path);

        $this->actingAs($student)->postJson('/api/classroom/delete_file', ['file_id' => $files[0]['file_id']])->assertJson(['success' => false]);
        $this->actingAs($tutor)->postJson('/api/classroom/delete_file', ['file_id' => $files[0]['file_id']])->assertJson(['success' => true]);
        $this->assertDatabaseCount('course_files', 0);
    }

    public function test_quiz_flow_with_server_side_grading(): void
    {
        $tutor = $this->tutor();
        $student = $this->student();
        $outsider = $this->student('out@test.com');
        Course::create(['tutor_id' => $tutor->id, 'code' => 'M1', 'title' => 'Math']);
        $this->actingAs($student)->postJson('/api/classes/join_class', ['course_code' => 'M1']);

        $quiz = [
            'quiz_title' => 'Q1', 'quiz_courseCode' => 'M1', 'quiz_passingPercantage' => 50, 'quiz_totalPoints' => 999,
            'quiz_timeLimit' => 30,
            'quiz_questions' => [
                ['question_title' => '1+1', 'points' => 5, 'answers' => [
                    ['answer_title' => '2', 'is_correct' => true], ['answer_title' => '3', 'is_correct' => false]]],
                ['question_title' => 'Sky', 'points' => 3, 'answers' => [
                    ['answer_title' => 'blue', 'is_correct' => true], ['answer_title' => 'red', 'is_correct' => false]]],
            ],
        ];

        $this->actingAs($student)->postJson('/api/exam/create_quiz', $quiz)->assertJson(['success' => false]);
        $code = $this->actingAs($tutor)->postJson('/api/exam/create_quiz', $quiz)->assertJson(['success' => true])->json('quiz_code');
        $this->assertSame(5, strlen($code));
        $this->assertDatabaseHas('quizzes', ['code' => $code, 'total_points' => 8]); // computed on the server
        $this->postJson('/api/exam/create_quiz', $quiz)->assertJson(['success' => false]); // duplicate title

        $this->actingAs($outsider)->postJson('/api/exam/attempt_quiz', ['quiz_code' => $code])->assertJson(['success' => false]);

        $res = $this->actingAs($student)->postJson('/api/exam/attempt_quiz', ['quiz_code' => strtolower($code)])
            ->assertJson(['success' => true, 'time_left' => 30]);
        $this->assertStringNotContainsString('is_correct', $res->getContent()); // answers are not leaked
        $questions = $res->json('quiz_questions');
        $attemptId = $res->json('attempt_id');

        // someone else cannot submit this attempt
        $this->actingAs($outsider)->postJson('/api/exam/submit_quiz', ['attempt_id' => $attemptId, 'answers' => '{}'])->assertStatus(404);

        $correct = fn ($q) => collect($q['answers'])->firstWhere('answer_title', $q['question_title'] === '1+1' ? '2' : 'blue')['answer_id'];
        $wrong = fn ($q) => collect($q['answers'])->firstWhere('answer_title', $q['question_title'] === '1+1' ? '3' : 'red')['answer_id'];
        $answers = [$questions[0]['question_id'] => $correct($questions[0]), $questions[1]['question_id'] => $wrong($questions[1])];

        $this->actingAs($student)->postJson('/api/exam/submit_quiz', ['attempt_id' => $attemptId, 'answers' => json_encode($answers)])
            ->assertOk()->assertJson(['success' => true, 'score' => 5, 'total_points' => 8]);
        $this->postJson('/api/exam/submit_quiz', ['attempt_id' => $attemptId, 'answers' => json_encode($answers)])->assertStatus(400);
        $this->postJson('/api/exam/attempt_quiz', ['quiz_code' => $code])->assertJson(['success' => false, 'message' => 'You have already attempted this quiz.']);

        $data = $this->postJson('/api/classroom/fetch_class_data', ['course_code' => 'M1'])->json('data');
        $this->assertSame('yes', $data['quizzes'][0]['attempted']);
        $this->assertSame(5, $data['quizzes'][0]['score']);
        $tut = $this->actingAs($tutor)->postJson('/api/classroom/fetch_class_data', ['course_code' => 'M1'])->json('data');
        $this->assertSame(5, $tut['enrolments'][0]['quiz_attempts'][0]['score']);

        $quizId = $data['quizzes'][0]['quiz_id'];
        $this->actingAs($student)->postJson('/api/classroom/delete_quiz', ['quiz_id' => $quizId])->assertJson(['success' => false]);
        $this->actingAs($tutor)->postJson('/api/classroom/delete_quiz', ['quiz_id' => $quizId])->assertJson(['success' => true]);
        $this->assertDatabaseCount('quiz_questions', 0);
        $this->assertDatabaseCount('quiz_answers', 0);
        $this->assertDatabaseCount('quiz_attempts', 0);
    }

    public function test_quiz_time_limit_is_enforced(): void
    {
        $tutor = $this->tutor();
        $student = $this->student();
        $course = Course::create(['tutor_id' => $tutor->id, 'code' => 'M1', 'title' => 'Math']);
        $this->actingAs($student)->postJson('/api/classes/join_class', ['course_code' => 'M1']);
        $quiz = \App\Models\Quiz::create(['course_id' => $course->id, 'code' => 'ABCDE', 'title' => 'Q', 'total_points' => 1, 'time_limit' => 10]);
        $q = $quiz->questions()->create(['title' => 'q', 'points' => 1]);
        $q->answers()->create(['title' => 'a', 'is_correct' => true]);
        $attempt = \App\Models\QuizAttempt::create(['quiz_id' => $quiz->id, 'user_id' => $student->id, 'started_at' => now()->subMinutes(11)]);

        $this->postJson('/api/exam/submit_quiz', ['attempt_id' => $attempt->id, 'answers' => '{}'])->assertStatus(400);
        $this->postJson('/api/exam/attempt_quiz', ['quiz_code' => 'ABCDE'])->assertJson(['success' => false, 'message' => 'Time limit has passed for this quiz.']);
    }

    public function test_twilio_token_is_built_for_the_logged_in_user_only(): void
    {
        config(['services.twilio' => ['account_sid' => 'ACtest', 'auth_token' => 't', 'api_key' => 'SKtest', 'api_secret' => 'secretsecretsecretsecret']]);
        $tutor = $this->tutor();
        $student = $this->student();
        $outsider = $this->student('out@test.com');
        $course = Course::create(['tutor_id' => $tutor->id, 'code' => 'M1', 'title' => 'Math']);
        $course->enrollments()->create(['user_id' => $student->id, 'status' => 'accepted']);
        $course->lectures()->create(['code' => 'room1', 'title' => 'L', 'status' => 'enabled']);

        $this->actingAs($outsider)->getJson('/api/twilio/token?room=room1&identity=whoever')->assertStatus(403);
        $res = $this->actingAs($student)->getJson('/api/twilio/token?room=room1&identity=tutor||tutor@test.com')->assertOk();
        $jwt = $res->json('token');
        $payload = json_decode(base64_decode(strtr(explode('.', $jwt)[1], '-_', '+/')), true);
        $this->assertSame('Student||stu@test.com', $payload['grants']['identity']);
        $this->assertSame('room1', $payload['grants']['video']['room']);

        $this->actingAs($student)->getJson('/api/twilio/end?room=room1')->assertStatus(403);
    }

    public function test_static_pages_are_served(): void
    {
        $this->get('/')->assertRedirect('/welcome/index.html');
        $this->get('/classes')->assertRedirect('/classes/');
        $this->get('/nothing-here')->assertNotFound();
    }
}
