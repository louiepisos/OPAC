<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

// adds the settings table (slip header, printer, library name)
// and a real call number on books so the slip stops using the isbn
return new class extends Migration
{
    public function up(): void
    {
        if (!Schema::hasTable('settings')) {
            Schema::create('settings', function (Blueprint $table) {
                $table->string('key', 100)->primary();
                $table->text('value')->nullable();
                $table->timestamps();
            });
        }

        if (!Schema::hasColumn('books', 'call_number')) {
            Schema::table('books', function (Blueprint $table) {
                $table->string('call_number', 120)->nullable()->after('isbn');
            });
        }

        // when the copy from a slip comes back to the shelf
        if (!Schema::hasColumn('print_transactions', 'returned_at')) {
            Schema::table('print_transactions', function (Blueprint $table) {
                $table->timestamp('returned_at')->nullable()->after('printed_at');
            });
        }
    }

    public function down(): void
    {
        Schema::dropIfExists('settings');
    }
};
