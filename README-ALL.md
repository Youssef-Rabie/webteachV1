# WebTeach — the 7 features, everything in one package

Copy every file in this zip into the same path inside `C:\xampp\htdocs\webteach-laravel`,
overwriting what is there. Then run, in this order:

```
php artisan config:clear
php artisan migrate
```

`migrate` is required: feature 1 adds `users.email_verified_at` and the
`email_verification_codes` table. It also marks every account that already exists as
verified, so nobody who registered before gets locked out.

---

## 1. Email verification with a code
- Sign up creates the account but does not log you in. A 6-digit code is emailed.
- The browser goes to `/verify`, which asks for the code.
- Right code -> the email is marked verified and the user is logged in.
- Logging in before verifying also sends you to `/verify`.
- Code lasts 15 minutes, 5 wrong tries max, one resend a minute.
- New files: `app/Models/EmailVerificationCode.php`, `app/Mail/VerificationCodeMail.php`,
  `resources/views/emails/verification-code.blade.php`,
  `database/migrations/2025_06_02_000000_add_email_verification.php`, `public/verify/*`
- Changed: `AuthController`, `User` model, `routes/web.php`, `public/login/login.js`,
  `public/register/script.js`

## 2. Class code generated automatically
- `class_code` is optional now. Empty -> the server generates a 6-character code
  (no I, O, 0, 1 so it reads easily) and retries until it is unique.
- The created code is shown in the message: "Course created. Code: A7K2M9".
- Changed: `CourseController`, `public/classes/script.js`, `public/classes/index.html`

## 3. Students join as pending until the tutor accepts
- Joining creates the enrolment with `status = pending`.
- The tutor sees Accept / Reject next to a pending student in the classroom students table.
- Accept -> accepted. Reject -> the row is deleted.
- A pending student who opens the class gets "Your join request is still waiting for
  the tutor to accept it."
- New endpoint: `POST /api/classes/respond_enrolment` (`CourseController@respond`)
- Changed: `CourseController`, `ClassroomController`, `routes/web.php`,
  `public/classroom/script.js`

## 4. The student only sees the tutor
- Other students' video tiles are not created for a student. Their audio still plays.
- The participant counter is hidden for students.
- No emotion label and no emotion detection on your own tile.

## 5. Screen share keeps the camera on
- `shareScreen()` no longer stops the camera; the screen is published next to it.
- While sharing, the screen fills the stage and the camera shrinks into the
  bottom-right corner. Everyone sees that, so students see your face over the screen.

## 6. Tutor decides whether students may turn their camera off
- Tutor-only panel with the checkbox "Allow students to turn their camera off".
- Sent to everyone as a LiveKit data message, and re-sent to whoever joins later.
- Off -> the student's camera button is locked and a camera that was already off
  turns back on.
- A student whose camera is off shows a circle with the first letter of their name
  and the full name underneath.

## 7. Student meeting controls
- Mic, raise hand, and share screen.
- Raising a hand shows a hand badge on that student's tile for the tutor.

## Meeting room files
`public/meetingroom/index.html`, `script.js`, `styles.css`, `livekit-shim.js`.
The shim gained `publishData` + `dataReceived` so features 6 and 7 can pass small
messages between participants without a backend.

---

## .env — one thing to check
The MAIL block must appear **once**. Laravel keeps the first value it reads and
ignores later duplicates, so if `MAIL_MAILER=log` comes first the SMTP settings
below it are ignored and no email is ever sent.

```
MAIL_MAILER=smtp
MAIL_HOST=smtp.gmail.com
MAIL_PORT=587
MAIL_USERNAME=webteachservice@gmail.com
MAIL_PASSWORD=<the 16-character app password>
MAIL_FROM_ADDRESS=webteachservice@gmail.com
MAIL_FROM_NAME=WebTeach
```

`MAIL_ENCRYPTION` is not used by Laravel 12 (it is `MAIL_SCHEME` now). Leaving it in
does no harm.
