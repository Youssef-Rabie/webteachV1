<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Support\Facades\Storage;

class CourseFile extends Model
{
    protected $fillable = ['course_id', 'path', 'title', 'subtitle'];

    public function course(): BelongsTo
    {
        return $this->belongsTo(Course::class);
    }

    public function url(): string
    {
        return Storage::disk('public')->url($this->path);
    }
}
