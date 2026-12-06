<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Support\Facades\Schema;

class Setting extends Model
{
    protected $primaryKey = 'key';
    public $incrementing = false;
    protected $keyType = 'string';
    protected $fillable = ['key', 'value'];

    // every setting the librarian can change, with its starting value.
    // the slip header copies the official FM-USTP-LIB-02 form.
    public const DEFAULTS = [
        'library_name'      => 'University Library',
        'university_name'   => 'University of Science and Technology of Southern Philippines',
        'campus_name'       => '',
        'campuses'          => 'Alubijid | Balubal | Cagayan de Oro | Claveria | Jasaan | Oroquieta | Panaon | Villanueva',
        'form_code'         => 'FM-USTP-LIB-02',
        'form_revision'     => '00',
        'form_effective'    => '03.17.25',
        'slip_orientation'  => 'portrait',
        'allow_guest_slips' => '1',
        'courses'           => 'BSIT, BTLE, BAT, BSA, Faculty, Staff, Visitor',
        'google_books_key'  => '',
    ];

    public const PUBLIC_KEYS = [
        'library_name', 'university_name', 'campus_name', 'slip_orientation',
        'allow_guest_slips', 'courses',
    ];

    public static function allValues(): array
    {
        $values = self::DEFAULTS;
        if (!Schema::hasTable('settings')) {
            return $values;
        }
        foreach (self::query()->get() as $row) {
            if (array_key_exists($row->key, self::DEFAULTS)) {
                $values[$row->key] = (string) $row->value;
            }
        }
        return $values;
    }

    public static function getValue(string $key, ?string $fallback = null): ?string
    {
        return self::allValues()[$key] ?? $fallback;
    }

    public static function putMany(array $values): void
    {
        foreach ($values as $key => $value) {
            if (!array_key_exists($key, self::DEFAULTS)) {
                continue;
            }
            self::updateOrCreate(['key' => $key], ['value' => is_bool($value) ? ($value ? '1' : '0') : (string) $value]);
        }
    }
}
