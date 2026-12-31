<?php

declare(strict_types=1);

namespace MangaPeak;

/** Requests and answers: headers that protect the reader, the cookie that knows them, and proof that a form is ours. */
final class Http
{
    // What the pages may load, and from where. Fonts, and the files of the engines in the browser, are the only things
    // that come from other servers. js/models.js checks the fingerprint of each of these files.
    private const POLICY = [
        "default-src 'self'",
        "script-src 'self' blob: 'wasm-unsafe-eval' https://cdn.jsdelivr.net/npm/pdfjs-dist@6.5.438/ https://unpkg.com/pdfjs-dist@6.5.438/",
        "worker-src 'self' blob:",
        "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
        "font-src 'self' data: https://fonts.gstatic.com",
        "img-src 'self' data: blob:",
        "connect-src 'self' data: blob: https://cdn.jsdelivr.net https://unpkg.com https://huggingface.co https://*.hf.co https://hf-mirror.com https://www.modelscope.cn https://*.modelscope.cn",
        "object-src 'none'",
        "base-uri 'self'",
        "form-action 'self'",
        "frame-ancestors 'none'",
    ];

    /** Every page begins with this. "?lang=en" changes the language and leads back to the same page. */
    public static function start(): void
    {
        header('Content-Security-Policy: ' . implode('; ', self::POLICY));
        header('X-Content-Type-Options: nosniff');
        header('X-Frame-Options: DENY');
        header('Referrer-Policy: strict-origin-when-cross-origin');
        header('Cross-Origin-Opener-Policy: same-origin');
        header('Permissions-Policy: camera=(), microphone=(), geolocation=(), payment=()');
        header_remove('X-Powered-By');
        if (isset($_GET['lang'])) {
            self::cookie('lang', $_GET['lang'] === 'en' ? 'en' : 'ar');
            $rest = http_build_query(array_diff_key($_GET, ['lang' => '']));
            self::go(basename($_SERVER['SCRIPT_NAME']) . ($rest === '' ? '' : "?$rest"));
        }
    }

    /** A random number that stands for this browser. */
    private static function visitor(): string
    {
        static $id = null;
        if ($id === null) {
            $id = $_COOKIE['reader'] ?? '';
            if (!is_string($id) || !preg_match('/^[a-f0-9]{48}$/D', $id)) {
                $id = bin2hex(random_bytes(24));
            }
            self::cookie('reader', $id); // for one more year from now
        }
        return $id;
    }

    private static function cookie(string $name, string $value): void
    {
        $secure = ($_SERVER['HTTPS'] ?? '') !== '' && $_SERVER['HTTPS'] !== 'off';
        setcookie($name, $value, ['expires' => time() + 31536000, 'path' => '/', 'secure' => $secure, 'httponly' => true, 'samesite' => 'Lax']);
    }

    /** The names and lines of whoever sent this request. */
    public static function store(): Store
    {
        static $store = null;
        return $store ??= new Store(hash('sha256', self::visitor()));
    }

    /** Goes into every form and every question of a script. Another site can neither read it nor guess it. */
    public static function token(): string
    {
        return hash_hmac('sha256', 'form', self::visitor());
    }

    /** Whether this request was sent by a page of this site. */
    public static function ours(): bool
    {
        $token = $_SERVER['HTTP_X_TOKEN'] ?? $_POST['token'] ?? '';
        return is_string($token) && hash_equals(self::token(), $token);
    }

    public static function json(array $data, int $status = 200, string $cache = 'no-store'): never
    {
        http_response_code($status);
        header('Content-Type: application/json; charset=utf-8');
        header("Cache-Control: $cache");
        exit(json_encode($data, JSON_UNESCAPED_UNICODE | JSON_INVALID_UTF8_SUBSTITUTE));
    }

    /** After a form has done its work the browser gets a new page, so that reloading does not send the form again. */
    public static function go(string $page): never
    {
        header("Location: $page", true, 303);
        exit;
    }
}
