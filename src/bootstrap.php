<?php

declare(strict_types=1);

/*
 * bootstrap.php: loaded first by every page. Finds the classes in this folder, reads the settings
 * and makes sure that PHP has what the site needs.
 */

namespace MangaPeak;

const ROOT = __DIR__ . '/..';

$missing = array_filter(['mbstring', 'intl', 'pdo_sqlite'], static fn (string $name): bool => !extension_loaded($name));
if (PHP_VERSION_ID < 80100 || $missing) {
    http_response_code(500);
    exit('MangaPeak needs PHP 8.1 or newer with these extensions: mbstring, intl, pdo_sqlite. Missing here: ' . (implode(', ', $missing) ?: 'PHP 8.1'));
}

mb_internal_encoding('UTF-8');

spl_autoload_register(static function (string $class): void {
    if (str_starts_with($class, __NAMESPACE__ . '\\')) {
        $file = __DIR__ . '/' . substr($class, strlen(__NAMESPACE__) + 1) . '.php';
        if (is_file($file)) {
            require $file;
        }
    }
});

/** Text on its way into a page. Everything that is not written in views/ goes through here. */
function e(mixed $text): string
{
    return htmlspecialchars((string) $text, ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8');
}

/** The language of the page: what the reader has chosen, or Arabic. */
function lang(): string
{
    return ($_COOKIE['lang'] ?? '') === 'en' ? 'en' : 'ar';
}

/** A text of the site in the language of the page, from lang/. {name} is filled from $with. */
function t(string $key, array $with = []): string
{
    static $all = [];
    $all[lang()] ??= require ROOT . '/lang/' . lang() . '.php';
    $text = $all[lang()][$key] ?? $key;
    foreach ($with as $name => $value) {
        $text = str_replace('{' . $name . '}', (string) $value, $text);
    }
    return $text;
}

/** The texts whose keys begin with $start, for the scripts. The keys come without it. */
function texts(string $start): array
{
    $out = [];
    foreach (require ROOT . '/lang/' . lang() . '.php' as $key => $text) {
        if (str_starts_with($key, $start)) {
            $out[substr($key, strlen($start))] = $text;
        }
    }
    return $out;
}

/** A list of languages to choose from. */
function options(string $name, array $langs, string $chosen): string
{
    $rows = array_map(static fn (string $lang): string => "<option value=\"$lang\"" . ($lang === $chosen ? ' selected' : '') . '>' . e(t("lang.$lang")) . '</option>', $langs);
    return "<select name=\"$name\" id=\"$name\">" . implode('', $rows) . '</select>';
}

/** The address of a file in public/. It changes with the file, so that no browser goes on with an old one. */
function asset(string $file): string
{
    return "$file?v=" . base_convert((string) filemtime(ROOT . "/public/$file"), 10, 36);
}

/** Shows views/$view.php inside of the frame that all pages share. $data are its variables. */
function show(string $view, array $data = []): never
{
    extract($data, EXTR_SKIP);
    ob_start();
    require ROOT . "/views/$view.php";
    $content = ob_get_clean();
    $token = isset($scripts) ? Http::token() : ''; // it may set a cookie, which has to happen before the page begins
    require ROOT . '/views/layout.php';
    exit;
}

/** One setting, like "ai.key". A variable of the server (MANGAPEAK_AI_KEY) counts more than the file config.php. */
function config(string $name, mixed $default = null): mixed
{
    static $all = null;
    $all ??= is_file(ROOT . '/config.php') ? require ROOT . '/config.php' : [];
    $env = getenv('MANGAPEAK_' . strtoupper(str_replace('.', '_', $name)));
    if ($env !== false && $env !== '') {
        return $env;
    }
    $value = $all;
    foreach (explode('.', $name) as $part) {
        $value = is_array($value) ? ($value[$part] ?? null) : null;
    }
    return $value ?? $default;
}
