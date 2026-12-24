<?php
declare(strict_types=1);

/** Prestations, postes, clientes et agenda. Les droits d'entrée sont dans Api::ACTIONS. */
final class Metier
{
    public const CATEGORIES = ['coiffure', 'esthetique', 'onglerie', 'maquillage'];
    private const STATUTS = ['prevu', 'confirme', 'fait', 'absent', 'annule'];

    private static function texte(array $d, string $c, int $max): string
    {
        $v = $d[$c] ?? '';
        if (!is_scalar($v)) throw new Erreur('champ');
        return mb_substr(trim((string) $v), 0, $max);
    }

    private static function entier(array $d, string $c, int $min, int $max, ?int $vide = null): int
    {
        $v = $d[$c] ?? '';
        if ($v === '' && $vide !== null) return $vide;
        $n = filter_var($v, FILTER_VALIDATE_INT, ['options' => ['min_range' => $min, 'max_range' => $max]]);
        if ($n === false) throw new Erreur('champ');
        return $n;
    }

    // ---------- catalogue et postes ----------
    public static function catalogue(): array
    {
        return [
            'prestations' => Store::q('SELECT * FROM {t}prestations WHERE actif=1 ORDER BY categorie, nom')->fetchAll(),
            'postes' => Store::q('SELECT p.id, p.nom, p.espace, e.nom AS espace_nom FROM {t}postes p LEFT JOIN {t}espaces e ON e.id=p.espace ORDER BY p.nom')->fetchAll(),
            'employees' => Store::q('SELECT id, nom FROM {t}utilisateurs WHERE actif=1 ORDER BY nom')->fetchAll(),
        ];
    }

    public static function prestation_enregistrer(array $d): array
    {
        $nom = self::texte($d, 'nom', 80);
        $cat = self::texte($d, 'categorie', 20);
        if ($nom === '' || !in_array($cat, self::CATEGORIES, true)) throw new Erreur('champ');
        $duree = self::entier($d, 'duree', 5, 600);
        $pose = self::entier($d, 'pose', 0, 600, 0);
        $pd = self::entier($d, 'pose_debut', 0, 600, 0);
        if ($pose > 0 && $pd + $pose > $duree) throw new Erreur('pose');
        $prix = ($d['prix'] ?? '') === '' ? null : self::entier($d, 'prix', 0, 10000000); // saisi par le salon, jamais proposé
        $v = [$cat, $nom, $duree, $pd, $pose, $prix];
        if (!empty($d['id'])) Store::q('UPDATE {t}prestations SET categorie=?, nom=?, duree=?, pose_debut=?, pose=?, prix=? WHERE id=?', [...$v, (int) $d['id']]);
        else Store::q('INSERT INTO {t}prestations (categorie, nom, duree, pose_debut, pose, prix) VALUES (?,?,?,?,?,?)', $v);
        return [];
    }

    public static function prestation_retirer(array $d): array
    {
        Store::q('UPDATE {t}prestations SET actif=0 WHERE id=?', [(int) ($d['id'] ?? 0)]);
        return [];
    }

    public static function poste_ajouter(array $d): array
    {
        $nom = self::texte($d, 'nom', 60);
        if ($nom === '') throw new Erreur('champ');
        $espace = (int) ($d['espace'] ?? 0);
        if ($espace && !Store::q('SELECT 1 FROM {t}espaces WHERE id=?', [$espace])->fetch()) throw new Erreur('champ');
        Store::q('INSERT INTO {t}postes (nom, espace) VALUES (?,?)', [$nom, $espace ?: null]);
        return [];
    }

    public static function poste_retirer(array $d): array
    {
        $id = (int) ($d['id'] ?? 0);
        Store::q('UPDATE {t}rendezvous SET poste=NULL WHERE poste=?', [$id]);
        Store::q('DELETE FROM {t}postes WHERE id=?', [$id]);
        return [];
    }

    // ---------- clientes ----------
    /** Une employée ne voit que les clientes qu'elle reçoit. */
    private static function voit(array $u): array
    {
        return $u['role'] === 'employee'
            ? [' AND c.id IN (SELECT cliente FROM {t}rendezvous WHERE employee=? AND statut<>\'annule\' AND debut>=CURDATE())', [$u['id']]]
            : ['', []];
    }

    public static function clientes_liste(array $d, array $u): array
    {
        [$f, $p] = self::voit($u);
        $q = self::texte($d, 'recherche', 40);
        if ($q !== '') {
            $f .= ' AND (c.nom LIKE ? OR c.telephone LIKE ?)';
            $m = '%' . addcslashes($q, '%_\\') . '%';
            array_push($p, $m, $m);
        }
        return ['clientes' => Store::q('SELECT c.id, c.nom, c.telephone, c.allergies<>\'\' AS alerte FROM {t}clientes c WHERE c.efface=0' . $f . ' ORDER BY c.nom LIMIT 300', $p)->fetchAll()];
    }

    public static function cliente_lire(array $d, array $u): array
    {
        [$f, $p] = self::voit($u);
        $c = Store::q('SELECT c.* FROM {t}clientes c WHERE c.id=? AND c.efface=0' . $f, [(int) ($d['id'] ?? 0), ...$p])->fetch();
        if (!$c) throw new Erreur('introuvable', 404);
        $h = Store::q("SELECT r.debut, r.statut, GROUP_CONCAT(l.nom ORDER BY l.ordre SEPARATOR ', ') AS prestations
                       FROM {t}rendezvous r JOIN {t}rdv_lignes l ON l.rdv=r.id WHERE r.cliente=? GROUP BY r.id ORDER BY r.debut DESC LIMIT 50", [$c['id']])->fetchAll();
        return ['cliente' => $c, 'historique' => $h];
    }

    public static function cliente_enregistrer(array $d): array
    {
        $nom = self::texte($d, 'nom', 80);
        $email = self::texte($d, 'email', 120);
        if ($nom === '' || ($email !== '' && !filter_var($email, FILTER_VALIDATE_EMAIL))) throw new Erreur('champ');
        $v = [$nom, self::texte($d, 'telephone', 30), $email, self::texte($d, 'preferences', 500),
            self::texte($d, 'allergies', 500), self::texte($d, 'notes', 1000), empty($d['rappels']) ? 0 : 1];
        $id = (int) ($d['id'] ?? 0);
        if ($id) {
            Store::q('UPDATE {t}clientes SET nom=?, telephone=?, email=?, preferences=?, allergies=?, notes=?, rappels=? WHERE id=? AND efface=0', [...$v, $id]);
        } else {
            Store::q('INSERT INTO {t}clientes (nom, telephone, email, preferences, allergies, notes, rappels) VALUES (?,?,?,?,?,?,?)', $v);
            $id = Store::dernierId();
        }
        return ['id' => $id];
    }

    /** Droit à l'effacement : les données personnelles partent, les rendez-vous restent anonymes. */
    public static function cliente_effacer(array $d): array
    {
        $id = (int) ($d['id'] ?? 0);
        Store::q("UPDATE {t}clientes SET nom='—', telephone='', email='', preferences='', allergies='', notes='', rappels=0, efface=1 WHERE id=?", [$id]);
        Store::q("UPDATE {t}rendezvous SET note='' WHERE cliente=?", [$id]);
        return [];
    }

    // ---------- agenda ----------
    private static function jour(string $j): string
    {
        $d = DateTime::createFromFormat('!Y-m-d', $j);
        if (!$d || $d->format('Y-m-d') !== $j) throw new Erreur('champ');
        return $j;
    }

    public static function agenda(array $d, array $u): array
    {
        $jour = self::jour(self::texte($d, 'jour', 10));
        $f = $u['role'] === 'employee' ? ' AND r.employee=?' : '';
        $p = $f ? [$jour, $jour, $u['id']] : [$jour, $jour];
        $r = Store::q("SELECT r.id, r.debut, r.fin, r.statut, r.acompte, r.note, r.employee, e.nom AS employee_nom, p.nom AS poste_nom,
                   c.id AS cliente, c.nom AS cliente_nom, c.telephone, c.email, c.rappels, c.allergies,
                   (SELECT GROUP_CONCAT(l.nom ORDER BY l.ordre SEPARATOR ', ') FROM {t}rdv_lignes l WHERE l.rdv=r.id) AS prestations
                 FROM {t}rendezvous r JOIN {t}clientes c ON c.id=r.cliente JOIN {t}utilisateurs e ON e.id=r.employee
                 LEFT JOIN {t}postes p ON p.id=r.poste
                 WHERE r.debut>=? AND r.debut<DATE_ADD(?, INTERVAL 1 DAY)$f ORDER BY r.debut", $p)->fetchAll();
        return ['rendezvous' => $r];
    }

    private static function minutes(string $dt): int
    {
        return intdiv((new DateTimeImmutable($dt, new DateTimeZone('UTC')))->getTimestamp(), 60);
    }

    /** Une employée et un poste ne sont jamais réservés deux fois ; contrôle et écriture sous le même verrou. */
    public static function rdv_creer(array $d, array $u, array $salon): array
    {
        $jour = self::jour(self::texte($d, 'jour', 10));
        $heure = self::texte($d, 'heure', 5);
        if (!preg_match('/^([01]\d|2[0-3]):[0-5]\d$/', $heure)) throw new Erreur('champ');
        $cliente = (int) ($d['cliente'] ?? 0);
        $employee = (int) ($d['employee'] ?? 0);
        $poste = (int) ($d['poste'] ?? 0);
        $ids = is_array($d['prestations'] ?? null) ? array_slice(array_map('intval', $d['prestations']), 0, 10) : [];
        if (!$ids
            || !Store::q('SELECT 1 FROM {t}clientes WHERE id=? AND efface=0', [$cliente])->fetch()
            || !Store::q('SELECT 1 FROM {t}utilisateurs WHERE id=? AND actif=1', [$employee])->fetch()
            || ($poste && !Store::q('SELECT 1 FROM {t}postes WHERE id=?', [$poste])->fetch())) throw new Erreur('champ');
        $lignes = [];
        foreach ($ids as $id) {
            $l = Store::q('SELECT * FROM {t}prestations WHERE id=? AND actif=1', [$id])->fetch();
            if (!$l) throw new Erreur('champ');
            $lignes[] = $l;
        }
        $debut = self::minutes("$jour $heure");
        [$occ, $fin] = Creneaux::occupation($debut, $lignes);
        $sql = fn(int $m) => gmdate('Y-m-d H:i:s', $m * 60);
        $minuit = self::minutes("$jour 00:00");
        Accueil::ouvert($jour, $debut - $minuit, $fin - $minuit);

        $verrou = 'lamsa_agenda_' . $salon['code'];
        if ((int) Store::ms('SELECT GET_LOCK(?, 10)', [$verrou])->fetchColumn() !== 1) throw new Erreur('serveur', 503);
        try {
            $autres = Store::q("SELECT id, employee, poste, debut, fin FROM {t}rendezvous
                                WHERE statut NOT IN ('annule','absent') AND debut<? AND fin>? AND (employee=? OR poste=?)",
                [$sql($fin), $sql($debut), $employee, $poste])->fetchAll();
            foreach ($autres as $a) {
                if ($poste && (int) $a['poste'] === $poste) throw new Erreur('conflit_poste', 409);
                if ((int) $a['employee'] === $employee) {
                    $l = Store::q('SELECT duree, pose_debut, pose FROM {t}rdv_lignes WHERE rdv=? ORDER BY ordre', [$a['id']])->fetchAll();
                    if (Creneaux::chevauche($occ, Creneaux::occupation(self::minutes($a['debut']), $l)[0])) throw new Erreur('conflit_employee', 409);
                }
            }
            Store::q('INSERT INTO {t}rendezvous (cliente, employee, poste, debut, fin, note) VALUES (?,?,?,?,?,?)',
                [$cliente, $employee, $poste ?: null, $sql($debut), $sql($fin), self::texte($d, 'note', 300)]);
            $rdv = Store::dernierId();
            foreach ($lignes as $i => $l) {
                Store::q('INSERT INTO {t}rdv_lignes (rdv, ordre, prestation, nom, duree, pose_debut, pose, prix) VALUES (?,?,?,?,?,?,?,?)',
                    [$rdv, $i, $l['id'], $l['nom'], $l['duree'], $l['pose_debut'], $l['pose'], $l['prix']]);
            }
        } finally {
            Store::ms('SELECT RELEASE_LOCK(?)', [$verrou]);
        }
        return ['id' => $rdv];
    }

    /** Un rendez-vous annulé ou manqué ne revient pas : on en crée un autre (le créneau a pu être repris). */
    public static function rdv_statut(array $d): array
    {
        $s = self::texte($d, 'statut', 10);
        $r = Store::q('SELECT statut FROM {t}rendezvous WHERE id=?', [(int) ($d['id'] ?? 0)])->fetch();
        if (!$r) throw new Erreur('introuvable', 404);
        if (!in_array($s, self::STATUTS, true) || in_array($r['statut'], ['annule', 'absent'], true)) throw new Erreur('champ');
        Store::q('UPDATE {t}rendezvous SET statut=? WHERE id=?', [$s, (int) $d['id']]);
        return [];
    }

    public static function rdv_rappel_email(array $d, array $u, array $salon): array
    {
        $r = Store::q("SELECT r.debut, c.nom, c.email, c.rappels FROM {t}rendezvous r JOIN {t}clientes c ON c.id=r.cliente
                       WHERE r.id=? AND r.statut IN ('prevu','confirme')", [(int) ($d['id'] ?? 0)])->fetch();
        if (!$r || $r['email'] === '' || !$r['rappels']) throw new Erreur('rappel');
        if ($salon['code'] === 'demo') throw new Erreur('demo', 403);
        $q = date('d/m/Y H:i', strtotime($r['debut']));
        $texte = "Bonjour {$r['nom']}, rappel de votre rendez-vous du $q chez {$salon['nom']}.\n\n"
            . "Hello {$r['nom']}, a reminder of your appointment on $q at {$salon['nom']}.\n\n"
            . "مرحبا {$r['nom']}، نذكّرك بموعدك يوم $q لدى {$salon['nom']}.\n";
        $de = (string) conf('mail_from', 'lamsa@jawladev.com');
        if (!mail($r['email'], '=?UTF-8?B?' . base64_encode($salon['nom']) . '?=', $texte,
            "From: Lamsa <$de>\r\nContent-Type: text/plain; charset=utf-8\r\nContent-Transfer-Encoding: 8bit")) throw new Erreur('rappel');
        return [];
    }
}
