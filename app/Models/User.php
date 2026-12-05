<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Foundation\Auth\User as Authenticatable;

class User extends Authenticatable
{
    use HasFactory;

    protected $fillable = [
        'name', 'email', 'password', 'birth_date', 'type', 'status', 'registered_ip', 'last_access_at',
    ];

    protected $hidden = ['password', 'remember_token'];

    protected function casts(): array
    {
        return [
            'password' => 'hashed',
            'birth_date' => 'date',
            'last_access_at' => 'datetime',
            'email_verified_at' => 'datetime',
        ];
    }

    public function isTutor(): bool
    {
        return $this->type === 'tutor';
    }

    public function courses(): HasMany
    {
        return $this->hasMany(Course::class, 'tutor_id');
    }

    public function enrollments(): HasMany
    {
        return $this->hasMany(Enrollment::class);
    }
}
