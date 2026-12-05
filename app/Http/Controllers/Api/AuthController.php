<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\User;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;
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

        Auth::login($user);
        $request->session()->regenerate();

        return response()->json([
            'success' => true,
            'message' => 'Registered successfully.',
            'user_id' => $user->id,
        ]);
    }

    public function logout(Request $request): JsonResponse
    {
        Auth::logout();
        $request->session()->invalidate();
        $request->session()->regenerateToken();

        return response()->json(['success' => true, 'message' => 'Logged out.']);
    }
}
