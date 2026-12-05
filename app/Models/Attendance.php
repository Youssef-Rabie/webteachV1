<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class Attendance extends Model
{
    public const EMOTIONS = ['happy', 'focused', 'sad', 'angry', 'surprised', 'shocked', 'confused', 'away'];

    protected $fillable = [
        'lecture_id', 'user_id',
        'happy_count', 'focused_count', 'sad_count', 'angry_count',
        'surprised_count', 'shocked_count', 'confused_count', 'away_count',
    ];

    public function lecture(): BelongsTo
    {
        return $this->belongsTo(Lecture::class);
    }

    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }

    public function dominantEmotion(): ?string
    {
        $best = null;
        $max = 0;
        foreach (self::EMOTIONS as $emotion) {
            $value = (int) $this->{$emotion.'_count'};
            if ($value > $max) {
                $max = $value;
                $best = $emotion;
            }
        }

        return $best;
    }
}
