<?php
declare(strict_types=1);

/** Contrat d'administration de la vitrine (v1) : licences seulement, jamais de donnée métier ni de mot de passe. */
final class ClientsConsole
{
    private static function client(array $s): array
    {
        Store::useTenant($s);
        $statut = $s['statut'];
        if ($statut !== 'suspendu' && Api::lectureSeule($s)) $statut = $statut === 'grace' ? 'grace' : 'lecture_seule';
        return [
            'id' => $s['code'], 'nom' => $s['nom'], 'contact_email' => $s['contact_email'],
            'licence' => ['type' => $s['type'], 'debut' => $s['debut'], 'fin' => $s['fin'], 'statut' => $statut],
            'utilisateurs' => (int) Store::q('SELECT COUNT(*) FROM {t}utilisateurs WHERE actif=1')->fetchColumn(),
            'limite_utilisateurs' => $s['limite_utilisateurs'], 'modules' => [],
            'cree' => substr($s['cree'], 0, 10),
            'derniere_connexion' => $s['derniere_connexion'] ? date('c', strtotime($s['derniere_connexion'])) : null,
        ];
    }

    private static function trouver(string $code): array|false
    {
        return $code === 'demo' ? false : Store::ms('SELECT * FROM _ms_salons WHERE code=?', [$code])->fetch();
    }

    public static function liste(int $now): array
    {
        $clients = array_map(self::client(...), Store::ms("SELECT * FROM _ms_salons WHERE code<>'demo' ORDER BY cree LIMIT 2000")->fetchAll());
        return ['api' => 1, 'app' => 'lamsa', 'version' => version_app(), 'generated' => date('c', $now), 'clients' => $clients];
    }

    private static function refus(int $code, string $err, string $client, string $action): array
    {
        return [$code, ['ok' => false, 'err' => $err], $client, $action];
    }

    public static function evaluation(array $b): array
    {
        $nom = mb_substr(trim((string) ($b['nom'] ?? '')), 0, 120);
        $email = trim((string) ($b['contact_email'] ?? ''));
        $jours = filter_var($b['jours'] ?? null, FILTER_VALIDATE_INT);
        if ($nom === '' || strlen($email) > 120 || !filter_var($email, FILTER_VALIDATE_EMAIL)) return self::refus(400, 'corps', '-', 'evaluation');
        if ($jours === false || $jours < 1 || $jours > 60) return self::refus(422, 'jours', '-', 'evaluation');

        $racine = substr(preg_replace('/[^a-z0-9]/', '', strtolower((string) iconv('UTF-8', 'ASCII//TRANSLIT//IGNORE', $nom))), 0, 10);
        if (strlen($racine) < 3 || in_array($racine, ['admin', 'demo', 'tous'], true)) $racine = 'salon';
        do { $code = $racine . random_int(100, 9999); } while (self::trouver($code));

        Api::creerSalon($code, $nom, '', 'gerante', bin2hex(random_bytes(24)));
        Store::ms('UPDATE _ms_salons SET fin=DATE_ADD(CURDATE(), INTERVAL ? DAY), contact_email=? WHERE code=?', [$jours, $email, $code]);
        self::inviter($code, $email);
        return [200, ['ok' => true, 'client' => self::client(self::trouver($code))], $code, 'evaluation'];
    }

    private static function inviter(string $code, string $email): void
    {
        $secret = bin2hex(random_bytes(32));
        Store::ms('INSERT INTO _ms_invitations VALUES (?,?,?,?)', [hash('sha256', $secret), $code, 'gerante', time() + 7 * 86400]);
        $lien = rtrim((string) conf('app_url', 'https://lamsa.jawladev.com'), '/') . '/#invitation=' . $secret;
        $texte = "Bienvenue sur Lamsa. Choisissez votre mot de passe (lien valable 7 jours) :\n$lien\nCode du salon : $code — identifiant : gerante\n\n"
            . "Welcome to Lamsa. Choose your password (link valid for 7 days):\n$lien\nSalon code: $code — username: gerante\n\n"
            . "مرحبا بكم في لمسة. اختاروا كلمة السر (الرابط صالح 7 أيام):\n$lien\nرمز الصالون: $code — اسم المستخدم: gerante\n";
        $de = (string) conf('mail_from', 'lamsa@jawladev.com');
        if (!mail($email, '=?UTF-8?B?' . base64_encode('Lamsa · لمسة') . '?=', $texte,
            "From: Lamsa <$de>\r\nContent-Type: text/plain; charset=utf-8\r\nContent-Transfer-Encoding: 8bit")) {
            error_log('lamsa : invitation non envoyée pour ' . $code);
        }
    }

    public static function licence(array $b): array
    {
        $id = (string) ($b['id'] ?? '');
        $action = (string) ($b['action'] ?? '');
        $nom = 'licence:' . preg_replace('/[^a-z]/', '', $action);
        $s = Store::codeValide($id) ? self::trouver($id) : false;
        if (!$s) return self::refus(404, 'client', '-', $nom);
        $date = fn($v) => is_string($v) && ($d = DateTime::createFromFormat('!Y-m-d', $v)) && $d->format('Y-m-d') === $v;
        switch ($action) {
            case 'prolonger':
                $j = filter_var($b['jours'] ?? null, FILTER_VALIDATE_INT);
                if ($j === false || $j < 1 || $j > 3660) return self::refus(422, 'jours', $id, $nom);
                if ($s['fin'] === null) return self::refus(409, 'illimitee', $id, $nom);
                Store::ms('UPDATE _ms_salons SET fin=DATE_ADD(GREATEST(fin, CURDATE()), INTERVAL ? DAY) WHERE code=?', [$j, $id]);
                break;
            case 'fin':
                if (!$date($b['date'] ?? null)) return self::refus(422, 'date', $id, $nom);
                Store::ms('UPDATE _ms_salons SET fin=? WHERE code=?', [$b['date'], $id]);
                break;
            case 'suspendre':
                Store::ms("UPDATE _ms_salons SET statut='suspendu' WHERE code=?", [$id]);
                break;
            case 'reactiver':
                Store::ms('UPDATE _ms_salons SET statut=? WHERE code=?', [$s['type'] === 'essai' ? 'essai' : 'actif', $id]);
                break;
            case 'convertir':
                if ($s['type'] !== 'essai') return self::refus(409, 'deja_payant', $id, $nom);
                $type = $b['type'] ?? '';
                $limite = filter_var($b['limite_utilisateurs'] ?? null, FILTER_VALIDATE_INT);
                if (!in_array($type, ['mensuel', 'annuel'], true) || !$date($b['fin'] ?? null) || $limite === false || $limite < 1) {
                    return self::refus(422, 'valeur', $id, $nom);
                }
                Store::ms("UPDATE _ms_salons SET statut='actif', type=?, fin=?, limite_utilisateurs=? WHERE code=?", [$type, $b['fin'], $limite, $id]);
                break;
            default:
                return self::refus(400, 'corps', $id, $nom);
        }
        return [200, ['ok' => true, 'client' => self::client(self::trouver($id))], $id, $nom];
    }
}
