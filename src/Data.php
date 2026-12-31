<?php

declare(strict_types=1);

namespace MangaPeak;

/** The word lists in data/, and tables made of them, which are kept in var/cache. */
final class Data
{
    /** @var array<string, mixed> */
    private static array $open = [];

    /** One file of data/, or one list in it: Data::list('spellings', 'en'). */
    public static function list(string $file, string ...$path): mixed
    {
        $value = self::$open[$file] ??= require ROOT . "/data/$file.php";
        foreach ($path as $part) {
            $value = $value[$part] ?? '';
        }
        return $value;
    }

    /**
     * The entries of a list, "a=b; c=d" or one in a row, each as its parts.
     *
     * @return list<list<string>>
     */
    public static function entries(string $text, string $between = '/;|\n/'): array
    {
        $rows = array_filter(array_map('trim', preg_split($between, $text)), static fn (string $row): bool => $row !== '');
        return array_values(array_map(static fn (string $row): array => array_map('trim', explode('=', $row)), $rows));
    }

    /**
     * "gonna=going to; im i'm=i am" as a table from every spelling to its form.
     *
     * @return array<string, string>
     */
    public static function swaps(string $text): array
    {
        $map = [];
        foreach (self::entries($text) as [$from, $to]) {
            foreach (explode(' ', $from) as $way) {
                $map[$way] = $to;
            }
        }
        return $map;
    }

    /**
     * A table that takes a while to make. It is made once and kept as a PHP file, which the server holds in its
     * memory from then on. When a list or a class changes, it is made again.
     */
    public static function kept(string $name, callable $make): array
    {
        if (isset(self::$open["kept $name"])) {
            return self::$open["kept $name"];
        }
        $folder = ROOT . '/var/cache';
        $file = $folder . '/' . preg_replace('/[^a-z]+/', '-', $name) . '-' . self::version() . '.php';
        if (!is_file($file)) {
            $made = $make();
            if (is_dir($folder) || @mkdir($folder, 0770, true)) {
                $draft = $file . '.' . bin2hex(random_bytes(4));
                // Written under another name first, so that nobody ever reads half a table.
                if (@file_put_contents($draft, '<?php return ' . var_export($made, true) . ';') === false || !@rename($draft, $file)) {
                    @unlink($draft);
                }
            }
            return self::$open["kept $name"] = $made;
        }
        return self::$open["kept $name"] = require $file;
    }

    private static function version(): string
    {
        static $version = null;
        return $version ??= substr(hash('xxh64', implode(' ', array_map('filemtime', [...glob(ROOT . '/data/*.php'), ...glob(ROOT . '/src/*.php')]))), 0, 10);
    }
}
