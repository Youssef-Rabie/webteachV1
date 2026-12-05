<?php

namespace App\Console\Commands;

use Carbon\Carbon;
use Illuminate\Console\Command;
use Illuminate\Support\Facades\DB;

/**
 * Copies the data of the old WebTeach database (feroo_dome) into the new schema.
 *
 * The old database is read through the "legacy" connection (LEGACY_DB_* in .env).
 * Rows that point to something that no longer exists (orphans) are skipped and counted.
 * Safe to run again: rows that already exist are skipped.
 */
class ImportLegacyData extends Command
{
    protected $signature = 'webteach:import-legacy
        {--uploads= : Folder with the old uploaded files (old backend/uploaded_files)}
        {--dry-run : Run everything, then roll back and only print the report}';

    protected $description = 'Import users, courses, lectures, quizzes and attendance from the old WebTeach database';

    private array $report = [];

    private const FILE_EXTENSIONS = ['pdf', 'doc', 'docx', 'ppt', 'pptx', 'xls', 'xlsx', 'txt', 'csv', 'zip', 'rar',
        'jpg', 'jpeg', 'png', 'gif', 'webp', 'mp3', 'mp4', 'mov', 'webm'];

    public function handle(): int
    {
        $old = DB::connection('legacy');
        try {
            $old->getPdo();
        } catch (\Throwable $e) {
            $this->error('Cannot connect to the legacy database: '.$e->getMessage());
            $this->line('Import backend/webteach_database.sql into a database and set LEGACY_DB_* in .env.');

            return self::FAILURE;
        }

        DB::beginTransaction();
        try {
            $users = $this->users($old);
            $courses = $this->courses($old, $users);
            $this->enrollments($old, $users, $courses);
            $lectures = $this->lectures($old, $courses);
            $this->files($old, $courses);
            $this->attendance($old, $users, $lectures);
            $quizzes = $this->quizzes($old, $courses);
            $questions = $this->questions($old, $quizzes);
            $this->answers($old, $questions);
            $this->attempts($old, $users, $quizzes);
        } catch (\Throwable $e) {
            DB::rollBack();
            $this->error('Import failed, nothing was saved: '.$e->getMessage());

            return self::FAILURE;
        }

        if ($this->option('dry-run')) {
            DB::rollBack();
            $this->warn('Dry run: nothing was saved.');
        } else {
            DB::commit();
        }

        $this->table(['Table', 'Imported', 'Skipped (already there)', 'Skipped (orphan/invalid)'],
            collect($this->report)->map(fn ($r, $t) => [$t, $r['ok'], $r['dup'], $r['bad']])->values()->all());

        return self::SUCCESS;
    }

    private function count(string $table, string $what): void
    {
        $this->report[$table] ??= ['ok' => 0, 'dup' => 0, 'bad' => 0];
        $this->report[$table][$what]++;
    }

    private function date(?string $value): ?string
    {
        $value = trim((string) $value);
        if ($value === '' || $value === '0') {
            return null;
        }
        foreach (['!Y-m-d h:i A', '!Y-m-d H:i:s', '!Y-m-d H:i', '!Y-m-d'] as $format) {
            try {
                if (Carbon::hasFormat($value, ltrim($format, '!'))) {
                    return Carbon::createFromFormat($format, $value)->format('Y-m-d H:i:s');
                }
            } catch (\Throwable) {
                // try the next format
            }
        }

        return null;
    }

    private function birthDate(?string $value): ?string
    {
        $d = $this->date($value);

        return ($d && substr($d, 0, 4) >= '1900' && $d < now()->format('Y-m-d')) ? substr($d, 0, 10) : null;
    }

    private function users($old): array
    {
        $map = []; // lower(email) => id
        foreach ($old->table('users')->orderBy('user_id')->get() as $r) {
            $email = trim($r->user_email);
            $existing = DB::table('users')->whereRaw('lower(email) = ?', [strtolower($email)])->value('id');
            if ($existing) {
                $map[strtolower($email)] = $existing;
                $this->count('users', 'dup');
                continue;
            }
            $created = $this->date($r->user_dateCreated) ?? now()->format('Y-m-d H:i:s');
            DB::table('users')->insert([
                'id' => $r->user_id,
                'name' => $r->user_name,
                'email' => $email,
                'password' => $r->user_password, // bcrypt hashes work as they are
                'birth_date' => $this->birthDate($r->user_date),
                'type' => $r->user_type === 'tutor' ? 'tutor' : 'student',
                'status' => $r->user_status === 'disabled' ? 'disabled' : 'enabled',
                'registered_ip' => $r->user_ip ?: null,
                'last_access_at' => $this->date($r->user_lastAccess),
                'created_at' => $created,
                'updated_at' => $created,
            ]);
            $map[strtolower($email)] = $r->user_id;
            $this->count('users', 'ok');
        }

        return $map;
    }

    private function courses($old, array $users): array
    {
        $map = ['by_id' => [], 'by_code' => []];
        foreach ($old->table('courses')->orderBy('course_id')->get() as $r) {
            $tutor = $users[strtolower(trim($r->course_adminEmail))] ?? null;
            if (! $tutor) {
                $this->count('courses', 'bad');
                continue;
            }
            $existing = DB::table('courses')->where('code', $r->course_code)->value('id');
            if ($existing) {
                $map['by_id'][$r->course_id] = $existing;
                $map['by_code'][strtolower($r->course_code)] = $existing;
                $this->count('courses', 'dup');
                continue;
            }
            $created = $this->date($r->course_dateCreated) ?? now()->format('Y-m-d H:i:s');
            DB::table('courses')->insert([
                'id' => $r->course_id,
                'tutor_id' => $tutor,
                'code' => $r->course_code,
                'title' => $r->course_title,
                'status' => $r->course_status === 'disabled' ? 'disabled' : 'enabled',
                'created_at' => $created,
                'updated_at' => $this->date($r->course_dateModified) ?? $created,
            ]);
            $map['by_id'][$r->course_id] = $r->course_id;
            $map['by_code'][strtolower($r->course_code)] = $r->course_id;
            $this->count('courses', 'ok');
        }

        return $map;
    }

    private function enrollments($old, array $users, array $courses): void
    {
        foreach ($old->table('enrolments')->orderBy('enrolment_id')->get() as $r) {
            $course = $courses['by_id'][(int) $r->enrolment_courseId] ?? null;
            $user = $users[strtolower(trim($r->enrolment_userEmail))] ?? null;
            if (! $course || ! $user) {
                $this->count('enrollments', 'bad');
                continue;
            }
            if (DB::table('enrollments')->where('course_id', $course)->where('user_id', $user)->exists()) {
                $this->count('enrollments', 'dup');
                continue;
            }
            $created = $this->date($r->enrolment_dateCreated) ?? now()->format('Y-m-d H:i:s');
            DB::table('enrollments')->insert([
                'course_id' => $course,
                'user_id' => $user,
                'status' => in_array($r->enrolment_status, ['pending', 'accepted', 'rejected'], true) ? $r->enrolment_status : 'accepted',
                'created_at' => $created,
                'updated_at' => $created,
            ]);
            $this->count('enrollments', 'ok');
        }
    }

    private function lectures($old, array $courses): array
    {
        $map = []; // lecture_code => id
        foreach ($old->table('lectures')->orderBy('lecture_id')->get() as $r) {
            $course = $courses['by_code'][strtolower(trim($r->lecture_courseCode))] ?? null;
            if (! $course || trim($r->lecture_code) === '') {
                $this->count('lectures', 'bad');
                continue;
            }
            $existing = DB::table('lectures')->where('code', $r->lecture_code)->value('id');
            if ($existing) {
                $map[$r->lecture_code] = $existing;
                $this->count('lectures', 'dup');
                continue;
            }
            $created = $this->date($r->lecture_dateCreated) ?? now()->format('Y-m-d H:i:s');
            DB::table('lectures')->insert([
                'id' => $r->lecture_id,
                'course_id' => $course,
                'code' => $r->lecture_code,
                'title' => (string) $r->lecture_title,
                'status' => $r->lecture_status === 'disabled' ? 'disabled' : 'enabled',
                'ended_at' => $this->date($r->lecture_dateEnded),
                'created_at' => $created,
                'updated_at' => $created,
            ]);
            $map[$r->lecture_code] = $r->lecture_id;
            $this->count('lectures', 'ok');
        }

        return $map;
    }

    private function files($old, array $courses): void
    {
        $uploads = $this->option('uploads');
        foreach ($old->table('files')->orderBy('file_id')->get() as $r) {
            $course = $courses['by_code'][strtolower(trim($r->file_courseCode))] ?? null;
            $name = basename(parse_url($r->file_path, PHP_URL_PATH) ?: '');
            $ext = strtolower(pathinfo($name, PATHINFO_EXTENSION));
            $source = $uploads ? rtrim($uploads, '/\\').DIRECTORY_SEPARATOR.$name : null;
            if (! $course || ! in_array($ext, self::FILE_EXTENSIONS, true) || ! $source || ! is_file($source)) {
                $this->count('course_files', 'bad');
                continue;
            }
            $path = 'course_files/'.$course.'/'.$name;
            if (DB::table('course_files')->where('path', $path)->exists()) {
                $this->count('course_files', 'dup');
                continue;
            }
            if (! $this->option('dry-run')) {
                \Storage::disk('public')->put($path, file_get_contents($source));
            }
            $created = $this->date($r->file_dateCreated) ?? now()->format('Y-m-d H:i:s');
            DB::table('course_files')->insert([
                'course_id' => $course,
                'path' => $path,
                'title' => $r->file_title,
                'subtitle' => $r->file_subTitle,
                'created_at' => $created,
                'updated_at' => $created,
            ]);
            $this->count('course_files', 'ok');
        }
    }

    private function attendance($old, array $users, array $lectures): void
    {
        foreach ($old->table('attendance')->orderBy('attendance_id')->get() as $r) {
            $lecture = $lectures[$r->attendance_lectureCode] ?? null;
            $user = $users[strtolower(trim($r->attendance_userEmail))] ?? null;
            if (! $lecture || ! $user) {
                $this->count('attendances', 'bad');
                continue;
            }
            if (DB::table('attendances')->where('lecture_id', $lecture)->where('user_id', $user)->exists()) {
                $this->count('attendances', 'dup');
                continue;
            }
            $created = $this->date($r->attendance_dateCreated) ?? now()->format('Y-m-d H:i:s');
            DB::table('attendances')->insert([
                'lecture_id' => $lecture,
                'user_id' => $user,
                'happy_count' => max(0, (int) $r->attendance_happyCount),
                'focused_count' => max(0, (int) $r->attendance_focusedCount),
                'sad_count' => max(0, (int) $r->attendance_sadCount),
                'angry_count' => max(0, (int) $r->attendance_angryCount),
                'surprised_count' => max(0, (int) $r->attendance_surprisedCount),
                'shocked_count' => max(0, (int) $r->attendance_shockedCount),
                'confused_count' => max(0, (int) $r->attendance_confusedCount),
                'away_count' => max(0, (int) $r->attendance_awayCount),
                'created_at' => $created,
                'updated_at' => $created,
            ]);
            $this->count('attendances', 'ok');
        }
    }

    private function quizzes($old, array $courses): array
    {
        $map = [];
        foreach ($old->table('quizzes')->orderBy('quiz_id')->get() as $r) {
            $course = $courses['by_code'][strtolower(trim($r->quiz_courseCode))] ?? null;
            if (! $course) {
                $this->count('quizzes', 'bad');
                continue;
            }
            $code = strtoupper($r->quiz_code);
            $existing = DB::table('quizzes')->where('code', $code)->value('id');
            if ($existing) {
                $map[$r->quiz_id] = $existing;
                $this->count('quizzes', 'dup');
                continue;
            }
            if (DB::table('quizzes')->where('course_id', $course)->where('title', $r->quiz_title)->exists()) {
                $this->count('quizzes', 'bad');
                continue;
            }
            $created = $this->date($r->quiz_createdAt) ?? now()->format('Y-m-d H:i:s');
            DB::table('quizzes')->insert([
                'id' => $r->quiz_id,
                'course_id' => $course,
                'code' => $code,
                'title' => $r->quiz_title,
                'passing_percentage' => min(100, max(0, (int) $r->quiz_passingPercantage)),
                'total_points' => max(0, (int) $r->quiz_totalPoints),
                'time_limit' => max(1, (int) $r->quiz_timeLimit),
                'created_at' => $created,
                'updated_at' => $created,
            ]);
            $map[$r->quiz_id] = $r->quiz_id;
            $this->count('quizzes', 'ok');
        }

        return $map;
    }

    private function questions($old, array $quizzes): array
    {
        $map = [];
        foreach ($old->table('quiz_questions')->orderBy('question_id')->get() as $r) {
            $quiz = $quizzes[$r->quiz_id] ?? null;
            if (! $quiz) {
                $this->count('quiz_questions', 'bad');
                continue;
            }
            if (DB::table('quiz_questions')->where('id', $r->question_id)->exists()) {
                $map[$r->question_id] = $r->question_id;
                $this->count('quiz_questions', 'dup');
                continue;
            }
            DB::table('quiz_questions')->insert([
                'id' => $r->question_id,
                'quiz_id' => $quiz,
                'title' => (string) $r->question_title,
                'points' => max(0, (int) $r->points),
                'created_at' => now(),
                'updated_at' => now(),
            ]);
            $map[$r->question_id] = $r->question_id;
            $this->count('quiz_questions', 'ok');
        }

        return $map;
    }

    private function answers($old, array $questions): void
    {
        foreach ($old->table('quiz_answers')->orderBy('answer_id')->get() as $r) {
            $question = $questions[$r->question_id] ?? null;
            if (! $question) {
                $this->count('quiz_answers', 'bad');
                continue;
            }
            if (DB::table('quiz_answers')->where('id', $r->answer_id)->exists()) {
                $this->count('quiz_answers', 'dup');
                continue;
            }
            DB::table('quiz_answers')->insert([
                'id' => $r->answer_id,
                'quiz_question_id' => $question,
                'title' => (string) $r->answer_title,
                'is_correct' => (bool) $r->is_correct,
                'created_at' => now(),
                'updated_at' => now(),
            ]);
            $this->count('quiz_answers', 'ok');
        }
    }

    private function attempts($old, array $users, array $quizzes): void
    {
        foreach ($old->table('quiz_attempts')->orderBy('attempt_id')->get() as $r) {
            $quiz = $quizzes[$r->quiz_id] ?? null;
            $user = $users[strtolower(trim((string) $r->user_email))] ?? null;
            $started = $this->date($r->started_at);
            if (! $quiz || ! $user || ! $started) {
                $this->count('quiz_attempts', 'bad');
                continue;
            }
            if (DB::table('quiz_attempts')->where('quiz_id', $quiz)->where('user_id', $user)->exists()) {
                $this->count('quiz_attempts', 'dup');
                continue;
            }
            DB::table('quiz_attempts')->insert([
                'quiz_id' => $quiz,
                'user_id' => $user,
                'started_at' => $started,
                'completed_at' => $this->date($r->completed_at),
                'score' => max(0, (int) $r->score),
                'created_at' => $started,
                'updated_at' => $started,
            ]);
            $this->count('quiz_attempts', 'ok');
        }
    }
}
