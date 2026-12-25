<?php
declare(strict_types=1);

final class Erreur extends RuntimeException
{
    public function __construct(public string $cle, public int $http = 400) { parent::__construct($cle); }
}

/** Toutes les actions de l'application. Les droits sont vérifiés ici, côté serveur. */
final class Api
{
    private const ROLES = ['gerante', 'reception', 'employee'];
    private const LANGUES = ['fr', 'en', 'ar'];
    private const STATUTS = ['essai', 'actif', 'grace', 'suspendu'];
    /** action => [rôles autorisés, écriture métier] */
    private const ACTIONS = [
        'moi' => [self::ROLES, false],
        'deconnexion' => [self::ROLES, false],
        'mot_de_passe' => [self::ROLES, false],
        'langue' => [self::ROLES, false],
        'salon_lire' => [self::ROLES, false],
        'salon_enregistrer' => [['gerante'], true],
        'espace_ajouter' => [['gerante'], true],
        'espace_retirer' => [['gerante'], true],
        'equipe_liste' => [['gerante'], false],
        'equipe_ajouter' => [['gerante'], true],
        'equipe_modifier' => [['gerante'], true],
        'catalogue' => [self::ROLES, false],
        'prestation_enregistrer' => [['gerante'], true],
        'prestation_retirer' => [['gerante'], true],
        'poste_ajouter' => [['gerante'], true],
        'poste_retirer' => [['gerante'], true],
        'clientes_liste' => [self::ROLES, false],
        'cliente_lire' => [self::ROLES, false],
        'cliente_enregistrer' => [['gerante', 'reception'], true],
        'cliente_effacer' => [['gerante'], true],
        'agenda' => [self::ROLES, false],
        'rdv_creer' => [['gerante', 'reception'], true],
        'rdv_statut' => [['gerante', 'reception'], true],
        'rdv_rappel_email' => [['gerante', 'reception'], true],
        'reglages' => [['gerante'], false],
        'reglages_enregistrer' => [['gerante'], true],
        'fermeture_ajouter' => [['gerante'], true],
        'fermeture_retirer' => [['gerante'], true],
        'produit_enregistrer' => [['gerante'], true],
        'produit_retirer' => [['gerante'], true],
        'forfait_enregistrer' => [['gerante'], true],
        'forfait_retirer' => [['gerante'], true],
        'commission_reglages' => [['gerante'], false],
        'commission_taux' => [['gerante'], true],
        'commission_regle' => [['gerante'], true],
        'statistiques' => [['gerante'], false],
        'recu_annuler' => [['gerante'], true],
        'demandes' => [['gerante', 'reception'], false],
        'demande_accepter' => [['gerante', 'reception'], true],
        'demande_refuser' => [['gerante', 'reception'], true],
        'attente' => [['gerante', 'reception'], false],
        'attente_ajouter' => [['gerante', 'reception'], true],
        'attente_retirer' => [['gerante', 'reception'], true],
        'stock_mouvement' => [['gerante', 'reception'], true],
        'forfaits_cliente' => [['gerante', 'reception'], false],
        'acompte' => [['gerante', 'reception'], true],
        'caisse_preparer' => [['gerante', 'reception'], false],
        'recu_creer' => [['gerante', 'reception'], true],
        'recu_lire' => [['gerante', 'reception'], false],
        'caisse_jour' => [['gerante', 'reception'], false],
        'commissions' => [self::ROLES, false],
        'produits' => [self::ROLES, false],
        'forfaits' => [self::ROLES, false],
        'sauvegardes_liste' => [['gerante'], false],
        'sauvegarde_creer' => [['gerante'], false],
        'sauvegarde_telecharger' => [['gerante'], false],
        'sauvegarde_restaurer' => [['gerante'], true],
    ];

    /** Codes qu'aucun client ne peut prendre. */
    private const RESERVES = ['admin', 'demo', 'tous'];
    /** Actions refusées à la démonstration publique. */
    private const HORS_DEMO = ['mot_de_passe', 'equipe_ajouter', 'equipe_modifier', 'sauvegardes_liste', 'sauvegarde_creer',
        'sauvegarde_telecharger', 'sauvegarde_restaurer', 'commission_taux'];

    public static function repondre(string $action, array $d, string $jeton, string $ip): array
    {
        if ($action === 'connexion') return self::connexion($d, $ip);
        if ($action === 'editeur_connexion') return self::editeurConnexion($d, $ip);
        if ($action === 'invitation') return self::invitation($d, $ip);
        if ($action === 'public_info') return Accueil::public_info($d);
        if ($action === 'public_creneaux') return Accueil::public_creneaux($d);
        if ($action === 'public_demander') return Accueil::public_demander($d, $ip);
        if (str_starts_with($action, 'editeur_')) return self::editeur($action, $d, $jeton);
        if (!isset(self::ACTIONS[$action])) throw new Erreur('action_inconnue', 404);

        [$salon, $u, $empreinte] = self::session($jeton);
        [$roles, $ecrit] = self::ACTIONS[$action];
        if (!in_array($u['role'], $roles, true)) throw new Erreur('interdit', 403);
        if ($u['doit_changer'] && !in_array($action, ['moi', 'deconnexion', 'mot_de_passe', 'langue'], true)) {
            throw new Erreur('changer_mdp_dabord', 403);
        }
        if ($ecrit && self::lectureSeule($salon)) throw new Erreur('lecture_seule', 403);

        if ($salon['code'] === 'demo' && in_array($action, self::HORS_DEMO, true)) throw new Erreur('demo', 403);
        $classe = 'Api';
        foreach ([Metier::class, Accueil::class, Caisse::class] as $c) if (method_exists($c, $action)) $classe = $c;
        $r = $classe === 'Api' ? self::$action($d, $u, $salon, $empreinte) : $classe::$action($d, $u, $salon);
        if ($ecrit) self::journal($u['identifiant'], $action);
        return $r;
    }

    // ---------- connexion ----------
    private static function connexion(array $d, string $ip): array
    {
        $code = strtolower(self::texte($d, 'salon', 16));
        $id = strtolower(self::texte($d, 'identifiant', 40));
        $mdp = (string) ($d['mdp'] ?? '');
        $frein = self::frein($ip . '|' . $code . '|' . $id);

        if ($code === 'demo') Demo::preparer();
        $salon = Store::codeValide($code) ? Store::ms('SELECT * FROM _ms_salons WHERE code=?', [$code])->fetch() : false;
        $u = false;
        if ($salon) {
            Store::useTenant($salon);
            Store::migrer();
            $u = Store::q('SELECT * FROM {t}utilisateurs WHERE identifiant=? AND actif=1', [$id])->fetch();
        }
        // Même travail et même message que le compte existe ou non.
        if (!password_verify($mdp, $u['mdp'] ?? self::leurre()) || !$u) {
            self::echec($frein);
            throw new Erreur('identifiants', 401);
        }
        if (self::suspendu($salon)) throw new Erreur('suspendu', 403);
        Store::ms('DELETE FROM _ms_tentatives WHERE cle=?', [$frein]);

        $secret = bin2hex(random_bytes(32));
        Store::q('DELETE FROM {t}sessions WHERE expire<?', [time()]);
        Store::q('INSERT INTO {t}sessions VALUES (?,?,?)', [hash('sha256', $secret), $u['id'], time() + 12 * 3600]);
        self::journal($u['identifiant'], 'connexion');
        Store::ms('UPDATE _ms_salons SET derniere_connexion=NOW() WHERE code=?', [$code]);
        return ['jeton' => $code . '.' . $secret] + self::profil($u, $salon);
    }

    /** @return array{0:array,1:array,2:string} salon, utilisateur, empreinte du jeton */
    private static function session(string $jeton): array
    {
        [$code, $secret] = array_pad(explode('.', $jeton, 2), 2, '');
        if (!Store::codeValide($code) || $secret === '') throw new Erreur('session', 401);
        $salon = Store::ms('SELECT * FROM _ms_salons WHERE code=?', [$code])->fetch();
        if (!$salon) throw new Erreur('session', 401);
        Store::useTenant($salon);
        Store::migrer();
        $h = hash('sha256', $secret);
        $u = Store::q('SELECT u.* FROM {t}sessions s JOIN {t}utilisateurs u ON u.id=s.utilisateur
                       WHERE s.jeton=? AND s.expire>? AND u.actif=1', [$h, time()])->fetch();
        if (!$u) throw new Erreur('session', 401);
        if (self::suspendu($salon)) throw new Erreur('suspendu', 403);
        return [$salon, $u, $h];
    }

    private static function profil(array $u, array $salon): array
    {
        return [
            'utilisateur' => ['identifiant' => $u['identifiant'], 'nom' => $u['nom'], 'role' => $u['role'],
                'langue' => $u['langue'], 'doit_changer' => (bool) $u['doit_changer']],
            'salon' => ['code' => $salon['code'], 'nom' => $salon['nom'], 'lecture_seule' => self::lectureSeule($salon), 'demo' => $salon['code'] === 'demo'],
        ];
    }

    private static function moi(array $d, array $u, array $salon): array { return self::profil($u, $salon); }

    private static function deconnexion(array $d, array $u, array $salon, string $h): array
    {
        Store::q('DELETE FROM {t}sessions WHERE jeton=?', [$h]);
        return [];
    }

    private static function mot_de_passe(array $d, array $u, array $salon, string $h): array
    {
        if (!password_verify((string) ($d['ancien'] ?? ''), $u['mdp'])) throw new Erreur('ancien_mdp');
        $n = self::nouveauMdp($d['nouveau'] ?? '');
        if (password_verify($n, $u['mdp'])) throw new Erreur('mdp_identique');
        Store::q('UPDATE {t}utilisateurs SET mdp=?, doit_changer=0 WHERE id=?', [password_hash($n, PASSWORD_DEFAULT), $u['id']]);
        Store::q('DELETE FROM {t}sessions WHERE utilisateur=? AND jeton<>?', [$u['id'], $h]);
        return [];
    }

    private static function langue(array $d, array $u): array
    {
        $l = (string) ($d['langue'] ?? '');
        if (!in_array($l, self::LANGUES, true)) throw new Erreur('champ');
        Store::q('UPDATE {t}utilisateurs SET langue=? WHERE id=?', [$l, $u['id']]);
        return [];
    }

    // ---------- salon ----------
    private static function salon_lire(array $d, array $u, array $salon): array
    {
        $p = Store::q('SELECT cle, valeur FROM {t}parametres')->fetchAll(PDO::FETCH_KEY_PAIR);
        return ['nom' => $salon['nom'], 'telephone' => $p['telephone'] ?? '', 'adresse' => $p['adresse'] ?? '',
            'espaces' => Store::q('SELECT id, nom FROM {t}espaces ORDER BY nom')->fetchAll()];
    }

    private static function salon_enregistrer(array $d, array $u, array $salon): array
    {
        $nom = self::texte($d, 'nom', 120);
        if ($nom === '') throw new Erreur('champ');
        Store::ms('UPDATE _ms_salons SET nom=? WHERE code=?', [$nom, $salon['code']]);
        foreach (['telephone' => 30, 'adresse' => 200] as $c => $max) {
            Store::q('REPLACE INTO {t}parametres VALUES (?,?)', [$c, self::texte($d, $c, $max)]);
        }
        return [];
    }

    private static function espace_ajouter(array $d): array
    {
        $nom = self::texte($d, 'nom', 60);
        if ($nom === '') throw new Erreur('champ');
        Store::q('INSERT INTO {t}espaces (nom) VALUES (?)', [$nom]);
        return [];
    }

    private static function espace_retirer(array $d): array
    {
        Store::q('DELETE FROM {t}espaces WHERE id=?', [(int) ($d['id'] ?? 0)]);
        return [];
    }

    // ---------- équipe ----------
    private static function equipe_liste(): array
    {
        return ['equipe' => Store::q('SELECT id, identifiant, nom, role, actif FROM {t}utilisateurs ORDER BY nom')->fetchAll()];
    }

    private static function equipe_ajouter(array $d, array $u, array $salon): array
    {
        if ($salon['limite_utilisateurs'] !== null
            && (int) Store::q('SELECT COUNT(*) FROM {t}utilisateurs WHERE actif=1')->fetchColumn() >= $salon['limite_utilisateurs']) {
            throw new Erreur('limite');
        }
        $id = strtolower(self::texte($d, 'identifiant', 40));
        $nom = self::texte($d, 'nom', 80);
        $role = (string) ($d['role'] ?? '');
        if (!preg_match('/^[a-z0-9._-]{3,40}$/', $id) || $nom === '' || !in_array($role, self::ROLES, true)) throw new Erreur('champ');
        if (Store::q('SELECT 1 FROM {t}utilisateurs WHERE identifiant=?', [$id])->fetch()) throw new Erreur('identifiant_pris');
        Store::q('INSERT INTO {t}utilisateurs (identifiant, nom, role, mdp) VALUES (?,?,?,?)',
            [$id, $nom, $role, password_hash(self::nouveauMdp($d['mdp'] ?? ''), PASSWORD_DEFAULT)]);
        return [];
    }

    private static function equipe_modifier(array $d): array
    {
        $c = Store::q('SELECT * FROM {t}utilisateurs WHERE id=?', [(int) ($d['id'] ?? 0)])->fetch();
        if (!$c) throw new Erreur('introuvable', 404);
        $role = (string) ($d['role'] ?? $c['role']);
        $actif = isset($d['actif']) ? (int) (bool) $d['actif'] : (int) $c['actif'];
        if (!in_array($role, self::ROLES, true)) throw new Erreur('champ');
        if ($c['role'] === 'gerante' && $c['actif'] && ($role !== 'gerante' || !$actif)
            && (int) Store::q("SELECT COUNT(*) FROM {t}utilisateurs WHERE role='gerante' AND actif=1")->fetchColumn() < 2) {
            throw new Erreur('derniere_gerante');
        }
        Store::q('UPDATE {t}utilisateurs SET role=?, actif=? WHERE id=?', [$role, $actif, $c['id']]);
        if (($d['mdp'] ?? '') !== '') {
            Store::q('UPDATE {t}utilisateurs SET mdp=?, doit_changer=1 WHERE id=?',
                [password_hash(self::nouveauMdp($d['mdp']), PASSWORD_DEFAULT), $c['id']]);
            Store::q('DELETE FROM {t}sessions WHERE utilisateur=?', [$c['id']]);
        }
        return [];
    }

    // ---------- console éditeur (aucune donnée métier) ----------
    private static function editeurConnexion(array $d, string $ip): array
    {
        $id = strtolower(self::texte($d, 'identifiant', 40));
        $frein = self::frein($ip . '|*|' . $id);
        $e = Store::ms('SELECT * FROM _ms_editeur WHERE identifiant=?', [$id])->fetch();
        if (!password_verify((string) ($d['mdp'] ?? ''), $e['mdp'] ?? self::leurre()) || !$e) {
            self::echec($frein);
            throw new Erreur('identifiants', 401);
        }
        Store::ms('DELETE FROM _ms_tentatives WHERE cle=?', [$frein]);
        $secret = bin2hex(random_bytes(32));
        Store::ms('DELETE FROM _ms_sessions WHERE expire<?', [time()]);
        Store::ms('INSERT INTO _ms_sessions VALUES (?,?,?)', [hash('sha256', $secret), $id, time() + 3600 * 4]);
        return ['jeton' => $secret];
    }

    private static function editeur(string $action, array $d, string $jeton): array
    {
        if (!Store::ms('SELECT 1 FROM _ms_sessions WHERE jeton=? AND expire>?', [hash('sha256', $jeton), time()])->fetch()) {
            throw new Erreur('session', 401);
        }
        if ($action === 'editeur_salons') {
            return ['salons' => Store::ms('SELECT code, nom, statut, fin, cree FROM _ms_salons ORDER BY cree DESC')->fetchAll()];
        }
        if ($action === 'editeur_licence') {
            $statut = (string) ($d['statut'] ?? '');
            $fin = self::texte($d, 'fin', 10);
            if (!in_array($statut, self::STATUTS, true) || ($fin !== '' && !preg_match('/^\d{4}-\d{2}-\d{2}$/', $fin))) throw new Erreur('champ');
            Store::ms('UPDATE _ms_salons SET statut=?, fin=? WHERE code=?', [$statut, $fin ?: null, self::texte($d, 'code', 16)]);
            return [];
        }
        if ($action === 'editeur_creer') {
            $code = strtolower(self::texte($d, 'code', 16));
            $nom = self::texte($d, 'nom', 120);
            $id = strtolower(self::texte($d, 'identifiant', 40));
            $base = self::texte($d, 'base', 64);
            if (!Store::codeValide($code) || $nom === '' || !preg_match('/^[a-z0-9._-]{3,40}$/', $id)
                || ($base !== '' && !preg_match('/^[A-Za-z0-9_]{1,64}$/', $base))) throw new Erreur('champ');
            $mdp = self::nouveauMdp($d['mdp'] ?? '');
            if (in_array($code, self::RESERVES, true) || Store::ms('SELECT 1 FROM _ms_salons WHERE code=?', [$code])->fetch()) throw new Erreur('code_pris');
            self::creerSalon($code, $nom, $base, $id, $mdp);
            return [];
        }
        throw new Erreur('action_inconnue', 404);
    }

    /** Les tables d'abord : un salon n'entre dans l'annuaire que s'il est complet. */
    public static function creerSalon(string $code, string $nom, string $base, string $id, string $mdp): void
    {
        Store::useTenant(['code' => $code, 'base' => $base]);
        Store::migrer();
        Store::q('REPLACE INTO {t}utilisateurs (identifiant, nom, role, mdp) VALUES (?,?,\'gerante\',?)',
            [$id, $id, password_hash($mdp, PASSWORD_DEFAULT)]);
        Store::ms('INSERT INTO _ms_salons (code, nom, base, debut, cree) VALUES (?,?,?,CURDATE(),NOW())', [$code, $nom, $base]);
    }

    /** Lien reçu par e-mail : la gérante choisit son mot de passe, une seule fois. */
    private static function invitation(array $d, string $ip): array
    {
        $frein = self::frein($ip . '|invitation');
        $h = hash('sha256', self::texte($d, 'invitation', 80));
        $i = Store::ms('SELECT * FROM _ms_invitations WHERE jeton=? AND expire>?', [$h, time()])->fetch();
        if (!$i) { self::echec($frein); throw new Erreur('invitation'); }
        $mdp = self::nouveauMdp($d['nouveau'] ?? '');
        Store::useTenant(Store::ms('SELECT * FROM _ms_salons WHERE code=?', [$i['code']])->fetch());
        Store::q('UPDATE {t}utilisateurs SET mdp=?, doit_changer=0 WHERE identifiant=?', [password_hash($mdp, PASSWORD_DEFAULT), $i['identifiant']]);
        Store::ms('DELETE FROM _ms_invitations WHERE jeton=?', [$h]);
        return ['salon' => $i['code'], 'identifiant' => $i['identifiant']];
    }

    // ---------- sauvegardes du salon (le sien uniquement) ----------
    private static function sauvegardes_liste(array $d, array $u, array $salon): array
    {
        return ['sauvegardes' => Sauvegardes::lister(strtoupper($salon['code']))];
    }

    private static function sauvegarde_creer(array $d, array $u, array $salon): array
    {
        Sauvegardes::creer(strtoupper($salon['code']), 'manuelle', $u['identifiant']);
        return [];
    }

    private static function sauvegarde_telecharger(array $d, array $u, array $salon): array
    {
        try { return Sauvegardes::fichier(self::texte($d, 'id', 40), strtoupper($salon['code'])); }
        catch (SauvegardesErreur) { throw new Erreur('introuvable', 404); }
    }

    private static function sauvegarde_restaurer(array $d, array $u, array $salon): array
    {
        try {
            Sauvegardes::restaurer(self::texte($d, 'id', 40), strtoupper($salon['code']), self::texte($d, 'confirme', 120), $u['identifiant']);
        } catch (SauvegardesErreur $e) {
            throw new Erreur($e->errCode === 'CONFIRMATION' ? 'confirmation' : 'restauration');
        }
        return [];
    }

    // ---------- outils ----------
    private static function texte(array $d, string $c, int $max): string
    {
        $v = $d[$c] ?? '';
        if (!is_scalar($v)) throw new Erreur('champ');
        return mb_substr(trim((string) $v), 0, $max);
    }

    public static function nouveauMdp(mixed $m): string
    {
        if (!is_string($m) || strlen($m) < 10 || strlen($m) > 72) throw new Erreur('mdp_court');
        return $m;
    }

    private static function suspendu(array $s): bool { return $s['statut'] === 'suspendu'; }

    public static function lectureSeule(array $s): bool
    {
        return $s['statut'] === 'grace' || ($s['fin'] !== null && $s['fin'] < date('Y-m-d'));
    }

    private static function leurre(): string
    {
        static $h = null;
        return $h ??= password_hash('leurre-sans-compte', PASSWORD_DEFAULT);
    }

    /** 5 échecs en 15 minutes bloquent la combinaison adresse + compte. */
    public static function frein(string $c): string
    {
        $cle = hash('sha256', $c);
        Store::ms('DELETE FROM _ms_tentatives WHERE debut<?', [time() - 900]);
        if ((int) Store::ms('SELECT n FROM _ms_tentatives WHERE cle=?', [$cle])->fetchColumn() >= 5) throw new Erreur('trop_essais', 429);
        return $cle;
    }

    public static function compter(string $cle): void { self::echec($cle); }

    private static function echec(string $cle): void
    {
        Store::ms('INSERT INTO _ms_tentatives VALUES (?,1,?) ON DUPLICATE KEY UPDATE n=n+1', [$cle, time()]);
    }

    private static function journal(string $qui, string $action): void
    {
        Store::q('INSERT INTO {t}journal (quand, qui, action) VALUES (NOW(),?,?)', [$qui, $action]);
    }
}
