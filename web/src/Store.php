<?php
declare(strict_types=1);

/** Accès aux données : le salon est choisi (useTenant) AVANT tout accès à ses tables. */
final class Store
{
    private static ?PDO $principale = null;
    private static ?PDO $salon = null;
    private static string $prefixe = '';

    public static function config(): array
    {
        $f = __DIR__ . '/config.php';
        if (is_file($f)) return require $f;
        return [
            'dsn' => (string) getenv('LAMSA_DB_DSN'),
            'user' => (string) getenv('LAMSA_DB_USER'),
            'pass' => (string) getenv('LAMSA_DB_PASS'),
            'install_key' => (string) getenv('LAMSA_INSTALL_KEY'),
            'data_dir' => (string) getenv('LAMSA_DATA_DIR'),
            'app_url' => (string) getenv('LAMSA_APP_URL'),
            'mail_from' => (string) getenv('LAMSA_MAIL_FROM'),
            'jawla_admin_http' => (string) getenv('LAMSA_JAWLA_HTTP'), // tests locaux seulement
        ];
    }

    private static function connecter(string $dsn): PDO
    {
        $c = self::config();
        return new PDO($dsn, $c['user'], $c['pass'], [
            PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
            PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
            PDO::ATTR_EMULATE_PREPARES => false,
        ]);
    }

    public static function principale(): PDO
    {
        return self::$principale ??= self::connecter(self::config()['dsn']);
    }

    /** $salon : ligne de _ms_salons (code validé, base propre facultative). */
    public static function useTenant(array $salon): void
    {
        $code = (string) $salon['code'];
        if (!self::codeValide($code)) throw new RuntimeException('code de salon invalide');
        $base = (string) ($salon['base'] ?? '');
        if ($base !== '') {
            if (!preg_match('/^[A-Za-z0-9_]{1,64}$/', $base)) throw new RuntimeException('nom de base invalide');
            self::$salon = self::connecter(preg_replace('/dbname=[^;]*/', 'dbname=' . $base, self::config()['dsn']));
        } else {
            self::$salon = self::principale();
        }
        self::$prefixe = '_t_' . $code . '_';
    }

    public static function codeValide(string $code): bool
    {
        return (bool) preg_match('/^[a-z0-9]{3,16}$/', $code);
    }

    /** Requête sur le salon choisi ; « {t} » est remplacé par son préfixe. */
    public static function q(string $sql, array $p = []): PDOStatement
    {
        if (self::$salon === null) throw new RuntimeException('aucun salon choisi');
        $s = self::$salon->prepare(str_replace('{t}', self::$prefixe, $sql));
        $s->execute($p);
        return $s;
    }

    /** Requête sur les tables communes _ms_*. */
    public static function ms(string $sql, array $p = []): PDOStatement
    {
        $s = self::principale()->prepare($sql);
        $s->execute($p);
        return $s;
    }

    public static function dernierId(): int
    {
        return (int) self::$salon->lastInsertId();
    }

    public static function connexionSalon(): PDO { return self::$salon; }

    /** Dossier de données (sauvegardes, journaux de la console) : hors dépôt, interdit au web. */
    public static function dossierDonnees(): string
    {
        $d = (string) (self::config()['data_dir'] ?? '') ?: dirname(__DIR__) . '/data';
        if (!is_dir($d)) mkdir($d, 0750, true);
        if (!is_file($d . '/.htaccess')) file_put_contents($d . '/.htaccess', "Require all denied\n");
        return $d;
    }

    public static function installerCommun(): void
    {
        $fin = ' ENGINE=InnoDB DEFAULT CHARSET=utf8mb4';
        self::ms('CREATE TABLE IF NOT EXISTS _ms_salons (
            code VARCHAR(16) PRIMARY KEY, nom VARCHAR(120) NOT NULL, base VARCHAR(64) NOT NULL DEFAULT \'\',
            statut VARCHAR(10) NOT NULL DEFAULT \'essai\', type VARCHAR(10) NOT NULL DEFAULT \'essai\', debut DATE NULL, fin DATE NULL,
            contact_email VARCHAR(120) NULL, limite_utilisateurs INT NULL, derniere_connexion DATETIME NULL, cree DATETIME NOT NULL)' . $fin);
        self::ms('CREATE TABLE IF NOT EXISTS _ms_invitations (
            jeton CHAR(64) PRIMARY KEY, code VARCHAR(16) NOT NULL, identifiant VARCHAR(40) NOT NULL, expire INT NOT NULL)' . $fin);
        self::ms('CREATE TABLE IF NOT EXISTS _ms_editeur (
            identifiant VARCHAR(40) PRIMARY KEY, mdp VARCHAR(255) NOT NULL)' . $fin);
        self::ms('CREATE TABLE IF NOT EXISTS _ms_sessions (
            jeton CHAR(64) PRIMARY KEY, identifiant VARCHAR(40) NOT NULL, expire INT NOT NULL)' . $fin);
        self::ms('CREATE TABLE IF NOT EXISTS _ms_tentatives (
            cle CHAR(64) PRIMARY KEY, n INT NOT NULL, debut INT NOT NULL)' . $fin);
    }

    public static function installerSalon(): void
    {
        $fin = ' ENGINE=InnoDB DEFAULT CHARSET=utf8mb4';
        self::q('CREATE TABLE IF NOT EXISTS {t}utilisateurs (
            id INT AUTO_INCREMENT PRIMARY KEY, identifiant VARCHAR(40) NOT NULL UNIQUE, nom VARCHAR(80) NOT NULL,
            role VARCHAR(10) NOT NULL, mdp VARCHAR(255) NOT NULL, langue CHAR(2) NOT NULL DEFAULT \'fr\',
            actif TINYINT NOT NULL DEFAULT 1, doit_changer TINYINT NOT NULL DEFAULT 1)' . $fin);
        self::q('CREATE TABLE IF NOT EXISTS {t}sessions (
            jeton CHAR(64) PRIMARY KEY, utilisateur INT NOT NULL, expire INT NOT NULL)' . $fin);
        self::q('CREATE TABLE IF NOT EXISTS {t}parametres (cle VARCHAR(40) PRIMARY KEY, valeur TEXT NOT NULL)' . $fin);
        self::q('CREATE TABLE IF NOT EXISTS {t}espaces (id INT AUTO_INCREMENT PRIMARY KEY, nom VARCHAR(60) NOT NULL)' . $fin);
        self::q('CREATE TABLE IF NOT EXISTS {t}postes (id INT AUTO_INCREMENT PRIMARY KEY, nom VARCHAR(60) NOT NULL, espace INT NULL)' . $fin);
        self::q('CREATE TABLE IF NOT EXISTS {t}prestations (
            id INT AUTO_INCREMENT PRIMARY KEY, categorie VARCHAR(20) NOT NULL, nom VARCHAR(80) NOT NULL, duree INT NOT NULL,
            pose_debut INT NOT NULL DEFAULT 0, pose INT NOT NULL DEFAULT 0, prix INT NULL, actif TINYINT NOT NULL DEFAULT 1)' . $fin);
        self::q('CREATE TABLE IF NOT EXISTS {t}clientes (
            id INT AUTO_INCREMENT PRIMARY KEY, nom VARCHAR(80) NOT NULL, telephone VARCHAR(30) NOT NULL DEFAULT \'\',
            email VARCHAR(120) NOT NULL DEFAULT \'\', preferences VARCHAR(500) NOT NULL DEFAULT \'\', allergies VARCHAR(500) NOT NULL DEFAULT \'\',
            notes VARCHAR(1000) NOT NULL DEFAULT \'\', rappels TINYINT NOT NULL DEFAULT 0, efface TINYINT NOT NULL DEFAULT 0)' . $fin);
        self::q('CREATE TABLE IF NOT EXISTS {t}rendezvous (
            id INT AUTO_INCREMENT PRIMARY KEY, cliente INT NOT NULL, employee INT NOT NULL, poste INT NULL,
            debut DATETIME NOT NULL, fin DATETIME NOT NULL, statut VARCHAR(10) NOT NULL DEFAULT \'prevu\',
            note VARCHAR(300) NOT NULL DEFAULT \'\', KEY (debut), KEY (cliente))' . $fin);
        self::q('CREATE TABLE IF NOT EXISTS {t}rdv_lignes (
            rdv INT NOT NULL, ordre INT NOT NULL, prestation INT NOT NULL, nom VARCHAR(80) NOT NULL, duree INT NOT NULL,
            pose_debut INT NOT NULL, pose INT NOT NULL, prix INT NULL, PRIMARY KEY (rdv, ordre))' . $fin);
        self::q('CREATE TABLE IF NOT EXISTS {t}journal (
            id INT AUTO_INCREMENT PRIMARY KEY, quand DATETIME NOT NULL, qui VARCHAR(40) NOT NULL, action VARCHAR(40) NOT NULL)' . $fin);
    }
}
