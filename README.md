# WebTeach (Laravel version)

WebTeach rebuilt on Laravel 12 (PHP 8.2+). Same pages and features as the old PHP version
(classes, lectures with Twilio video rooms, files, quizzes, emotion attendance), with a clean database.

## What changed

Database (`database/migrations`)
- InnoDB, utf8mb4 (Arabic works), real `DATETIME`/`DATE`/integer columns instead of text.
- Foreign keys with cascade delete, UNIQUE keys (user email, course code, lecture code, quiz code,
  one enrollment per user and course, one attendance row per user and lecture, one attempt per user and quiz) and indexes.
- Tables link by id (`user_id`, `course_id`, `lecture_id`) instead of by e-mail or code text.
- Tables: users, courses, enrollments, lectures, course_files, attendances, quizzes, quiz_questions, quiz_answers, quiz_attempts.

Code
- Eloquent models and controllers (`app/Http/Controllers/Api`), no raw SQL, so no SQL injection.
- The logged in user comes from the session cookie. The old version trusted the `user_email` sent by the browser,
  so anyone could act as anyone. Now tutors/students/enrolment are checked on the server for every call.
- Quizzes are graded on the server (the old version sent the correct answers to the browser and trusted the score it sent back).
- Uploads: only allowed file types, random names, stored in `storage/app/public` (not in a public folder with the SQL dumps).
- Twilio keys moved to `.env`. The room token identity is built on the server.
- The front end (`public/`) is the old one with small changes: API calls go to `/api/...`, the home page is `/home.html`
  (because `index.php` is Laravel's entry), and the quiz page sends the chosen answers instead of a score.

## Install

```bash
composer install
cp .env.example .env
php artisan key:generate
# database: SQLite works out of the box (touch database/database.sqlite).
# For MySQL/MariaDB set DB_CONNECTION=mysql and DB_HOST/DB_DATABASE/DB_USERNAME/DB_PASSWORD in .env (utf8mb4 database).
php artisan migrate
php artisan storage:link
php artisan serve        # http://127.0.0.1:8000
```

Serve it from the domain root (point the web server at `public/`). Fill in the `TWILIO_*` values in `.env`
for the meeting rooms. In production use `APP_ENV=production`, `APP_DEBUG=false` and HTTPS.

## Move the old data

1. Create a database (for example `feroo_dome`) and import the old `backend/webteach_database.sql` into it.
2. Put its details in the `LEGACY_DB_*` values of `.env`.
3. Run a test first, then the real import (old uploaded files are copied if you pass their folder):

```bash
php artisan webteach:import-legacy --dry-run
php artisan webteach:import-legacy --uploads=/path/to/old/backend/uploaded_files
```

It prints how many rows were imported and how many were skipped. Skipped rows are orphans of the old database
(for example enrolments of courses that were deleted, lectures of course codes that do not exist) or invalid data.
Passwords keep working (same bcrypt hashes). You can run it again safely, existing rows are skipped.

## Tests

```bash
php artisan test
```
