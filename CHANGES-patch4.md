# WebTeach patch 4 — feature 1: email verification with a code

## Before anything else
Run this once, it creates the table and the new column:

```
php artisan migrate
```

(The migration also marks every account that already exists as verified, so
nobody who registered before this gets locked out.)

## How it works now
1. Sign up -> the account is created but not usable yet. A 6-digit code is emailed.
2. The browser goes to a new page `/verify` and asks for the code.
3. Entering the right code marks the email verified and logs the user in.
4. Trying to log in before verifying sends you to the same `/verify` page.

## Backend
- `database/migrations/2025_06_02_000000_add_email_verification.php` (new)
  - adds `users.email_verified_at`
  - backfills it for existing users
  - creates `email_verification_codes` (email, code_hash, attempts, expires_at)
- `app/Models/EmailVerificationCode.php` (new)
- `app/Mail/VerificationCodeMail.php` (new) + `resources/views/emails/verification-code.blade.php` (new)
- `AuthController`
  - `register()` no longer logs the user in; it sends the code and returns
    `needs_verification: true`.
  - `verify()` (new): checks the code (15 minutes, 5 tries max), marks the email
    verified, logs in.
  - `resendCode()` (new): one new code a minute.
  - `login()` returns `needs_verification: true` for an unverified account.
  - If `MAIL_MAILER` is still `log`, sending throws on purpose so the front end
    says "check the mail settings" instead of silently doing nothing.
- `routes/web.php`: `POST /api/auth/verify_email`, `POST /api/auth/resend_code`
  (both public, throttled).
- `User` model: `email_verified_at` cast to a date.

## Front end
- `public/verify/` (new): index.html + styles.css + script.js — the code screen
  with a "send a new code" link.
- `public/register/script.js`: after a successful signup it goes to `/verify`.
- `public/login/login.js`: an unverified login also goes to `/verify`.

## .env
```
MAIL_MAILER=smtp
MAIL_HOST=smtp.gmail.com
MAIL_PORT=587
MAIL_USERNAME=webteachservice@gmail.com
MAIL_PASSWORD=xxxxxxxxxxxxxxxx
MAIL_ENCRYPTION=tls
MAIL_FROM_ADDRESS=webteachservice@gmail.com
MAIL_FROM_NAME="${APP_NAME}"
```
Then `php artisan config:clear`.
