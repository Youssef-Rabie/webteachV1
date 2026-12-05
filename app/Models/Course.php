<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

class Course extends Model
{
    protected $fillable = ['tutor_id', 'code', 'title', 'status'];

    public function tutor(): BelongsTo
    {
        return $this->belongsTo(User::class, 'tutor_id');
    }

    public function enrollments(): HasMany
    {
        return $this->hasMany(Enrollment::class);
    }

    public function lectures(): HasMany
    {
        return $this->hasMany(Lecture::class);
    }

    public function files(): HasMany
    {
        return $this->hasMany(CourseFile::class);
    }

    public function quizzes(): HasMany
    {
        return $this->hasMany(Quiz::class);
    }

    public function isEnrolled(User $user): bool
    {
        return $this->enrollments()->where('user_id', $user->id)->where('status', 'accepted')->exists();
    }

    public function canBeAccessedBy(User $user): bool
    {
        return $this->tutor_id === $user->id || $this->isEnrolled($user);
    }

    /** Same keys the front end already reads. */
    public function toLegacy(): array
    {
        return [
            'course_id' => $this->id,
            'course_adminEmail' => $this->tutor->email,
            'course_adminName' => $this->tutor->name,
            'course_code' => $this->code,
            'course_title' => $this->title,
            'course_status' => $this->status,
            'course_dateModified' => self::legacyDate($this->updated_at),
            'course_dateCreated' => self::legacyDate($this->created_at),
        ];
    }

    public static function legacyDate($date): string
    {
        return $date ? $date->copy()->timezone(config('app.timezone'))->format('Y-m-d h:i A') : '';
    }
}
