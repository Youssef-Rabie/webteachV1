<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Mail\VerificationCodeMail;
use App\Models\EmailVerificationCode;
use App\Models\User;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\Mail;
use Illuminate\Support\Facades\Validator;

class AuthController extends Controller
{
    public function login(Request $request): JsonResponse
    {
        $v = Validator::make($request->all(), [
            'email' => 'required|string',
            'password' => 'required|string',
        ]);
        if ($v->fails()) {
            return response()->json(['success' => false, 'message' => 'Some Inputs Are Missing.']);
        }

        $existing = User::where('email', $request->input('email'))->first();
        if ($existing && ! $existing->email_verified_at) {
            return response()->json([
                'success' => false,
                'needs_verification' => true,
                'user_email' => $existing->email,
                'message' => 'Verify your email first. We can send you a new code.',
            ]);
        }

        $ok = Auth::attempt([
            'email' => $request->input('email'),
            'password' => $request->input('password'),
            'status' => 'enabled',
        ]);
        if (! $ok) {
            return response()->json(['success' => false, 'message' => 'Incorrect email or password.']);
        }

        $request->session()->regenerate();
        $user = $request->user();
        $user->forceFill(['last_access_at' => now()])->save();

        return response()->json([
            'success' => true,
            'message' => 'Logging In.',
            'user_name' => $user->name,
            'user_type' => $user->type,
        ]);
    }

    public function register(Request $request): JsonResponse
    {
        $v = Validator::make($request->all(), [
            'user_name' => 'required|string|max:255',
            'user_email' => 'required|email|max:255',
            'user_password' => 'required|string|min:6|max:255',
            'user_type' => 'required|in:tutor,student',
            'user_date' => 'required|date|before:today',
        ]);
        if ($v->fails()) {
            return response()->json(['success' => false, 'message' => $v->errors()->first()]);
        }

        if (User::where('email', $request->input('user_email'))->exists()) {
            return response()->json(['success' => false, 'message' => 'Email already registered.']);
        }

        $user = User::create([
            'name' => $request->input('user_name'),
            'email' => $request->input('user_email'),
            'password' => $request->input('user_password'),
            'birth_date' => $request->input('user_date'),
            'type' => $request->input('user_type'),
            'status' => 'enabled',
            'registered_ip' => $request->ip(),
            'last_access_at' => now(),
        ]);

        // The account is not usable until the emailed code is entered
        try {
            self::sendVerificationCode($user);
        } catch (\Throwable $e) {
            report($e);

            return response()->json([
                'success' => false,
                'needs_verification' => true,
                'user_email' => $user->email,
                'message' => 'Account created, but the verification email could not be sent. Check the mail settings in .env, then ask for a new code.',
            ]);
        }

        return response()->json([
            'success' => true,
            'needs_verification' => true,
            'message' => 'We sent a 6-digit code to '.$user->email,
            'user_email' => $user->email,
            'user_id' => $user->id,
        ]);
    }

    public function verify(Request $request): JsonResponse
    {
        $v = Validator::make($request->all(), [
            'user_email' => 'required|email',
            'code' => 'required|string',
        ]);
        if ($v->fails()) {
            return response()->json(['success' => false, 'message' => 'Missing required fields.']);
        }

        $email = (string) $request->input('user_email');
        $user = User::where('email', $email)->first();
        if (! $user) {
            return response()->json(['success' => false, 'message' => 'No account with that email.']);
        }

        if (! $user->email_verified_at) {
            $record = EmailVerificationCode::where('email', $email)->latest('id')->first();

            if (! $record) {
                return response()->json(['success' => false, 'message' => 'No code was sent. Ask for a new one.']);
            }
            if ($record->expires_at->isPast()) {
                return response()->json(['success' => false, 'message' => 'That code expired. Ask for a new one.']);
            }
            if ($record->attempts >= 5) {
                return response()->json(['success' => false, 'message' => 'Too many wrong tries. Ask for a new code.']);
            }

            $hash = hash('sha256', trim((string) $request->input('code')));
            if (! hash_equals($record->code_hash, $hash)) {
                $record->increment('attempts');

                return response()->json(['success' => false, 'message' => 'Wrong code, try again.']);
            }

            $user->forceFill(['email_verified_at' => now()])->save();
            $record->delete();
        }

        Auth::login($user);
        $request->session()->regenerate();
        $user->forceFill(['last_access_at' => now()])->save();

        return response()->json([
            'success' => true,
            'message' => 'Email verified.',
            'user_name' => $user->name,
            'user_type' => $user->type,
        ]);
    }

    public function resendCode(Request $request): JsonResponse
    {
        $v = Validator::make($request->all(), [
            'user_email' => 'required|email',
        ]);
        if ($v->fails()) {
            return response()->json(['success' => false, 'message' => 'Missing required fields.']);
        }

        $user = User::where('email', (string) $request->input('user_email'))->first();
        if (! $user) {
            return response()->json(['success' => false, 'message' => 'No account with that email.']);
        }
        if ($user->email_verified_at) {
            return response()->json(['success' => false, 'message' => 'This email is already verified.']);
        }

        $last = EmailVerificationCode::where('email', $user->email)->latest('id')->first();
        if ($last && $last->created_at && $last->created_at->gt(now()->subMinute())) {
            return response()->json(['success' => false, 'message' => 'Wait a minute before asking for another code.']);
        }

        try {
            self::sendVerificationCode($user);
        } catch (\Throwable $e) {
            report($e);

            return response()->json(['success' => false, 'message' => 'Could not send the email. Check the mail settings in .env.']);
        }

        return response()->json(['success' => true, 'message' => 'A new code is on its way.']);
    }

    private static function sendVerificationCode(User $user): void
    {
        // With MAIL_MAILER=log nothing is delivered, so fail loudly instead
        if (config('mail.default') === 'log') {
            throw new \RuntimeException('MAIL_MAILER is still set to log.');
        }

        $code = (string) random_int(100000, 999999);

        EmailVerificationCode::create([
            'email' => $user->email,
            'code_hash' => hash('sha256', $code),
            'expires_at' => now()->addMinutes(15),
        ]);

        Mail::to($user->email)->send(new VerificationCodeMail($code, $user->name));
    }

    public function logout(Request $request): JsonResponse
    {
        Auth::logout();
        $request->session()->invalidate();
        $request->session()->regenerateToken();

        return response()->json(['success' => true, 'message' => 'Logged out.']);
    }
}
