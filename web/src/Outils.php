<?php
declare(strict_types=1);

/** Lecture des champs, paramètres du salon, envois. */
final class Outils
{
    public static function texte(array $d, string $c, int $max): string
    {
        $v = $d[$c] ?? '';
        if (!is_scalar($v)) throw new Erreur('champ');
        return mb_substr(trim((string) $v), 0, $max);
    }

    public static function entier(array $d, string $c, int $min, int $max, ?int $vide = null): int
    {
        $v = $d[$c] ?? '';
        if ($v === '' && $vide !== null) return $vide;
        $n = filter_var($v, FILTER_VALIDATE_INT, ['options' => ['min_range' => $min, 'max_range' => $max]]);
        if ($n === false) throw new Erreur('champ');
        return $n;
    }

    public static function date(string $j): string
    {
        $d = DateTime::createFromFormat('!Y-m-d', $j);
        if (!$d || $d->format('Y-m-d') !== $j) throw new Erreur('champ');
        return $j;
    }

    public static function heure(string $h): string
    {
        if (!preg_match('/^([01]\d|2[0-3]):[0-5]\d$/', $h)) throw new Erreur('champ');
        return $h;
    }

    /** « Maintenant » au salon (heure d'Alger), quelle que soit celle du serveur. */
    public static function maintenant(): DateTimeImmutable
    {
        return new DateTimeImmutable('now', new DateTimeZone('Africa/Algiers'));
    }

    public static function parametre(string $cle, string $defaut = ''): string
    {
        $v = Store::q('SELECT valeur FROM {t}parametres WHERE cle=?', [$cle])->fetchColumn();
        return $v === false ? $defaut : (string) $v;
    }

    public static function regler(string $cle, string $valeur): void
    {
        Store::q('REPLACE INTO {t}parametres VALUES (?,?)', [$cle, $valeur]);
    }

    public static function verrou(string $nom, callable $f): mixed
    {
        if ((int) Store::ms('SELECT GET_LOCK(?, 10)', [$nom])->fetchColumn() !== 1) throw new Erreur('serveur', 503);
        try { return $f(); } finally { Store::ms('SELECT RELEASE_LOCK(?)', [$nom]); }
    }

    public static function courriel(string $a, string $sujet, string $texte): bool
    {
        $de = (string) conf('mail_from', 'lamsa@jawladev.com');
        return mail($a, '=?UTF-8?B?' . base64_encode($sujet) . '?=', $texte,
            "From: Lamsa <$de>\r\nContent-Type: text/plain; charset=utf-8\r\nContent-Transfer-Encoding: 8bit");
    }

    /** Adresse d'un fournisseur de SMS : https public uniquement (jamais le serveur lui-même ni un réseau privé). */
    public static function urlSms(string $url): ?array
    {
        $u = parse_url($url);
        if (($u['scheme'] ?? '') !== 'https' || empty($u['host']) || isset($u['user']) || (isset($u['port']) && $u['port'] !== 443)) return null;
        $ip = filter_var($u['host'], FILTER_VALIDATE_IP) ? $u['host'] : gethostbyname($u['host']);
        if (!filter_var($ip, FILTER_VALIDATE_IP, FILTER_FLAG_NO_PRIV_RANGE | FILTER_FLAG_NO_RES_RANGE)) return null;
        return [$u['host'], $ip];
    }

    /** SMS facultatif : POST JSON {"to","message"} avec le jeton du salon. Désactivé par défaut, aucun fournisseur fourni. */
    public static function sms(string $telephone, string $message): bool
    {
        if (self::parametre('sms_actif') !== '1' || !function_exists('curl_init')) return false;
        $url = self::parametre('sms_url');
        $h = self::urlSms($url);
        $n = preg_replace('/^\+|^00/', '', preg_replace('/[^\d+]/', '', $telephone));
        if (!$h || strlen($n) < 9) return false;
        if ($n[0] === '0') $n = '213' . substr($n, 1);
        $c = curl_init($url);
        curl_setopt_array($c, [
            CURLOPT_POST => true, CURLOPT_RETURNTRANSFER => true, CURLOPT_TIMEOUT => 10,
            CURLOPT_FOLLOWLOCATION => false, CURLOPT_PROTOCOLS => CURLPROTO_HTTPS, CURLOPT_RESOLVE => [$h[0] . ':443:' . $h[1]],
            CURLOPT_HTTPHEADER => ['Content-Type: application/json', 'Authorization: Bearer ' . self::parametre('sms_jeton')],
            CURLOPT_POSTFIELDS => json_encode(['to' => $n, 'message' => $message], JSON_UNESCAPED_UNICODE),
        ]);
        curl_exec($c);
        $code = (int) curl_getinfo($c, CURLINFO_RESPONSE_CODE);
        curl_close($c);
        return $code >= 200 && $code < 300;
    }
}
