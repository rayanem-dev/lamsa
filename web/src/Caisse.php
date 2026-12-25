<?php
declare(strict_types=1);

/** Caisse, reçus, forfaits, commissions, stock et statistiques. Montants entiers en dinars, saisis par le salon. */
final class Caisse
{
    private const MODES = ['especes', 'carte', 'virement'];
    private const MAX = 10000000;

    // ---------- stock ----------
    public static function produits(): array
    {
        return ['produits' => Store::q('SELECT * FROM {t}produits WHERE actif=1 ORDER BY nom')->fetchAll()];
    }

    public static function produit_enregistrer(array $d): array
    {
        $nom = Outils::texte($d, 'nom', 80);
        if ($nom === '') throw new Erreur('champ');
        $v = [$nom, Outils::texte($d, 'unite', 20), Outils::entier($d, 'seuil', 0, self::MAX, 0),
            ($d['prix'] ?? '') === '' ? null : Outils::entier($d, 'prix', 0, self::MAX)];
        if (!empty($d['id'])) Store::q('UPDATE {t}produits SET nom=?, unite=?, seuil=?, prix=? WHERE id=?', [...$v, (int) $d['id']]);
        else Store::q('INSERT INTO {t}produits (nom, unite, seuil, prix) VALUES (?,?,?,?)', $v);
        return [];
    }

    public static function produit_retirer(array $d): array
    {
        Store::q('UPDATE {t}produits SET actif=0 WHERE id=?', [(int) ($d['id'] ?? 0)]);
        return [];
    }

    private static function bouger(int $produit, string $type, int $delta, string $motif, string $qui): void
    {
        Store::q('UPDATE {t}produits SET quantite=quantite+? WHERE id=?', [$delta, $produit]);
        Store::q('INSERT INTO {t}mouvements_stock (produit, quand, type, quantite, motif, qui) VALUES (?,?,?,?,?,?)',
            [$produit, Outils::maintenant()->format('Y-m-d H:i:s'), $type, $delta, $motif, $qui]);
    }

    /** entree / sortie : quantité ajoutée ou retirée ; inventaire : quantité comptée. */
    public static function stock_mouvement(array $d, array $u): array
    {
        $p = Store::q('SELECT * FROM {t}produits WHERE id=? AND actif=1', [(int) ($d['produit'] ?? 0)])->fetch();
        $type = Outils::texte($d, 'type', 12);
        if (!$p || !in_array($type, ['entree', 'sortie', 'inventaire'], true)) throw new Erreur('champ');
        $q = Outils::entier($d, 'quantite', 0, 1000000);
        $delta = ['entree' => $q, 'sortie' => -$q, 'inventaire' => $q - $p['quantite']][$type];
        if ($p['quantite'] + $delta < 0) throw new Erreur('erreur_stock');
        self::bouger((int) $p['id'], $type, $delta, Outils::texte($d, 'motif', 100), $u['identifiant']);
        return [];
    }

    // ---------- forfaits ----------
    public static function forfaits(): array
    {
        return ['forfaits' => Store::q('SELECT f.*, p.nom AS prestation_nom FROM {t}forfaits f JOIN {t}prestations p ON p.id=f.prestation WHERE f.actif=1 ORDER BY f.nom')->fetchAll()];
    }

    public static function forfait_enregistrer(array $d): array
    {
        $nom = Outils::texte($d, 'nom', 80);
        $p = (int) ($d['prestation'] ?? 0);
        if ($nom === '' || !Store::q('SELECT 1 FROM {t}prestations WHERE id=? AND actif=1', [$p])->fetch()) throw new Erreur('champ');
        Store::q('INSERT INTO {t}forfaits (nom, prestation, seances, prix) VALUES (?,?,?,?)',
            [$nom, $p, Outils::entier($d, 'seances', 2, 200), Outils::entier($d, 'prix', 0, self::MAX)]);
        return [];
    }

    public static function forfait_retirer(array $d): array
    {
        Store::q('UPDATE {t}forfaits SET actif=0 WHERE id=?', [(int) ($d['id'] ?? 0)]);
        return [];
    }

    public static function forfaits_cliente(array $d): array
    {
        return ['forfaits' => Store::q('SELECT id, nom, prestation, restantes FROM {t}forfaits_clientes WHERE cliente=? AND restantes>0 AND annule=0', [(int) ($d['cliente'] ?? 0)])->fetchAll()];
    }

    // ---------- commissions ----------
    /** Exception (employée + prestation), sinon exception de la prestation, sinon taux par défaut de l'employée. */
    private static function commission(int $employee, int $prestation, int $net): int
    {
        $r = Store::q('SELECT type, valeur FROM {t}commission_regles WHERE prestation=? AND employee IN (?,0) ORDER BY employee DESC LIMIT 1', [$prestation, $employee])->fetch();
        if ($r && $r['type'] === 'fixe') return (int) $r['valeur'];
        $taux = $r ? (int) $r['valeur'] : (int) Store::q('SELECT taux FROM {t}utilisateurs WHERE id=?', [$employee])->fetchColumn();
        return (int) round($net * $taux / 100);
    }

    public static function commission_reglages(): array
    {
        return ['employees' => Store::q('SELECT id, nom, taux FROM {t}utilisateurs WHERE actif=1 ORDER BY nom')->fetchAll(),
            'prestations' => Store::q('SELECT id, nom FROM {t}prestations WHERE actif=1 ORDER BY nom')->fetchAll(),
            'regles' => Store::q('SELECT r.*, p.nom AS prestation_nom, u.nom AS employee_nom FROM {t}commission_regles r JOIN {t}prestations p ON p.id=r.prestation LEFT JOIN {t}utilisateurs u ON u.id=r.employee')->fetchAll()];
    }

    public static function commission_taux(array $d): array
    {
        Store::q('UPDATE {t}utilisateurs SET taux=? WHERE id=?', [Outils::entier($d, 'taux', 0, 100), (int) ($d['employee'] ?? 0)]);
        return [];
    }

    public static function commission_regle(array $d): array
    {
        $p = (int) ($d['prestation'] ?? 0);
        $e = (int) ($d['employee'] ?? 0);
        $type = Outils::texte($d, 'type', 4);
        if (($d['valeur'] ?? '') === '') {
            Store::q('DELETE FROM {t}commission_regles WHERE employee=? AND prestation=?', [$e, $p]);
            return [];
        }
        if (!in_array($type, ['pct', 'fixe'], true) || !Store::q('SELECT 1 FROM {t}prestations WHERE id=?', [$p])->fetch()) throw new Erreur('champ');
        Store::q('REPLACE INTO {t}commission_regles VALUES (?,?,?,?)', [$e, $p, $type, Outils::entier($d, 'valeur', 0, $type === 'pct' ? 100 : self::MAX)]);
        return [];
    }

    /** Par employée pour un mois ; une employée ne voit que la sienne. */
    public static function commissions(array $d, array $u): array
    {
        $mois = Outils::texte($d, 'mois', 7);
        Outils::date($mois . '-01');
        $f = $u['role'] === 'gerante' ? '' : ' AND l.employee=?';
        return ['commissions' => Store::q("SELECT e.nom, SUM(l.net) AS net, SUM(l.commission) AS commission FROM {t}recu_lignes l
            JOIN {t}recus r ON r.id=l.recu JOIN {t}utilisateurs e ON e.id=l.employee
            WHERE r.annule=0 AND DATE_FORMAT(r.quand, '%Y-%m')=?$f GROUP BY l.employee, e.nom ORDER BY e.nom", $f ? [$mois, $u['id']] : [$mois])->fetchAll()];
    }

    // ---------- reçus ----------
    public static function acompte(array $d): array
    {
        $n = Store::q("UPDATE {t}rendezvous SET acompte=? WHERE id=? AND statut IN ('prevu','confirme')",
            [Outils::entier($d, 'montant', 0, self::MAX), (int) ($d['id'] ?? 0)]);
        return ['modifie' => $n->rowCount()];
    }

    /** Ce qu'il faut pour préparer un encaissement (à partir d'un rendez-vous ou à vide). */
    public static function caisse_preparer(array $d): array
    {
        $rdv = null;
        if (!empty($d['rdv'])) {
            $rdv = Store::q('SELECT id, cliente, employee, acompte FROM {t}rendezvous WHERE id=?', [(int) $d['rdv']])->fetch();
            if (!$rdv) throw new Erreur('introuvable', 404);
            $rdv['lignes'] = Store::q('SELECT prestation, prix FROM {t}rdv_lignes WHERE rdv=? ORDER BY ordre', [$rdv['id']])->fetchAll();
        }
        return ['rdv' => $rdv,
            'prestations' => Store::q('SELECT id, nom, prix FROM {t}prestations WHERE actif=1 ORDER BY nom')->fetchAll(),
            'produits' => Store::q('SELECT id, nom, prix, quantite FROM {t}produits WHERE actif=1 ORDER BY nom')->fetchAll(),
            'forfaits' => Store::q('SELECT id, nom, prix FROM {t}forfaits WHERE actif=1 ORDER BY nom')->fetchAll(),
            'employees' => Store::q('SELECT id, nom FROM {t}utilisateurs WHERE actif=1 ORDER BY nom')->fetchAll(),
            'clientes' => Store::q('SELECT id, nom FROM {t}clientes WHERE efface=0 ORDER BY nom LIMIT 1000')->fetchAll()];
    }

    /** lignes : [{type: prestation|produit|forfait|seance, ref, qte, prix, employee}] */
    public static function recu_creer(array $d, array $u, array $salon): array
    {
        $lignes = $d['lignes'] ?? null;
        if (!is_array($lignes) || !$lignes || count($lignes) > 30) throw new Erreur('champ');
        $cliente = (int) ($d['cliente'] ?? 0) ?: null;
        if ($cliente && !Store::q('SELECT 1 FROM {t}clientes WHERE id=? AND efface=0', [$cliente])->fetch()) throw new Erreur('champ');
        $mode = Outils::texte($d, 'mode', 10);
        if (!in_array($mode, self::MODES, true)) throw new Erreur('champ');
        $remise = Outils::entier($d, 'remise', 0, self::MAX, 0);
        $rdvId = (int) ($d['rdv'] ?? 0) ?: null;

        return Outils::verrou('lamsa_caisse_' . $salon['code'], function () use ($lignes, $cliente, $mode, $remise, $rdvId, $u) {
            $acompte = 0;
            if ($rdvId) {
                $r = Store::q('SELECT acompte, cliente FROM {t}rendezvous WHERE id=?', [$rdvId])->fetch();
                if (!$r) throw new Erreur('introuvable', 404);
                if (Store::q('SELECT 1 FROM {t}recus WHERE rdv=? AND annule=0', [$rdvId])->fetch()) throw new Erreur('deja_encaisse', 409);
                $acompte = (int) $r['acompte'];
                $cliente ??= (int) $r['cliente'];
            }
            $pretes = [];
            $seances = [];
            $stock = [];
            $sousTotal = 0;
            foreach ($lignes as $l) {
                if (!is_array($l)) throw new Erreur('champ');
                $type = Outils::texte($l, 'type', 12);
                $ref = (int) ($l['ref'] ?? 0);
                $qte = Outils::entier($l, 'qte', 1, 1000, 1);
                $employee = (int) ($l['employee'] ?? 0) ?: null;
                if ($employee && !Store::q('SELECT 1 FROM {t}utilisateurs WHERE id=? AND actif=1', [$employee])->fetch()) throw new Erreur('champ');
                $valeur = null; // base de commission d'une séance de forfait
                if ($type === 'seance') {
                    $x = Store::q('SELECT f.*, r.total, r.sous_total FROM {t}forfaits_clientes f JOIN {t}recus r ON r.id=f.recu WHERE f.id=? AND f.cliente=? AND f.annule=0', [$ref, $cliente])->fetch();
                    $seances[$ref] = ($seances[$ref] ?? 0) + 1;
                    if (!$x || $seances[$ref] > $x['restantes']) throw new Erreur('forfait');
                    $qte = 1;
                    $prix = 0;
                    $libelle = $x['nom'];
                    $valeur = (int) $x['valeur_seance'];
                } else {
                    $table = ['prestation' => 'prestations', 'produit' => 'produits', 'forfait' => 'forfaits'][$type] ?? null;
                    if (!$table) throw new Erreur('champ');
                    $x = Store::q("SELECT * FROM {t}$table WHERE id=? AND actif=1", [$ref])->fetch();
                    if (!$x) throw new Erreur('champ');
                    if (($l['prix'] ?? '') === '' && $x['prix'] === null) throw new Erreur('prix_requis');
                    $prix = ($l['prix'] ?? '') === '' ? (int) $x['prix'] : Outils::entier($l, 'prix', 0, self::MAX);
                    $libelle = $x['nom'];
                    if ($type === 'forfait') { $qte = 1; if (!$cliente) throw new Erreur('cliente_requise'); }
                    if ($type === 'produit') {
                        $stock[$ref] = ($stock[$ref] ?? 0) + $qte;
                        if ($stock[$ref] > $x['quantite']) throw new Erreur('erreur_stock');
                    }
                }
                $sousTotal += $prix * $qte;
                $pretes[] = compact('type', 'ref', 'libelle', 'qte', 'prix', 'employee', 'valeur') + ['fiche' => $x];
            }
            if ($remise > $sousTotal) throw new Erreur('erreur_remise');
            $total = $sousTotal - $remise;
            $acompte = min($acompte, $total);
            $numero = 1 + (int) Store::q('SELECT COALESCE(MAX(numero),0) FROM {t}recus')->fetchColumn();
            $pdo = Store::connexionSalon();
            $pdo->beginTransaction();
            try {
                Store::q('INSERT INTO {t}recus (numero, quand, cliente, rdv, sous_total, remise, acompte, total, mode, qui) VALUES (?,?,?,?,?,?,?,?,?,?)',
                    [$numero, Outils::maintenant()->format('Y-m-d H:i:s'), $cliente, $rdvId, $sousTotal, $remise, $acompte, $total, $mode, $u['identifiant']]);
                $recu = Store::dernierId();
                foreach ($pretes as $i => $l) {
                    $brut = $l['prix'] * $l['qte'];
                    $net = $l['type'] === 'seance' ? $l['valeur'] : ($sousTotal ? (int) round($brut * $total / $sousTotal) : 0);
                    $com = 0;
                    if ($l['employee'] && ($l['type'] === 'prestation' || $l['type'] === 'seance')) {
                        $com = self::commission($l['employee'], (int) ($l['type'] === 'seance' ? $l['fiche']['prestation'] : $l['ref']), $net);
                    }
                    // La vente d'un forfait n'est pas commissionnée : ses séances le sont, une à une.
                    Store::q('INSERT INTO {t}recu_lignes (recu, ordre, type, ref, libelle, qte, prix, employee, net, commission) VALUES (?,?,?,?,?,?,?,?,?,?)',
                        [$recu, $i, $l['type'], $l['ref'], $l['libelle'], $l['qte'], $l['prix'], $l['employee'], $l['type'] === 'forfait' ? 0 : $net, $com]);
                    if ($l['type'] === 'produit') self::bouger($l['ref'], 'vente', -$l['qte'], "reçu $numero", $u['identifiant']);
                    if ($l['type'] === 'seance') Store::q('UPDATE {t}forfaits_clientes SET restantes=restantes-1 WHERE id=?', [$l['ref']]);
                    if ($l['type'] === 'forfait') {
                        $f = $l['fiche'];
                        $valeurSeance = (int) round($net / $f['seances']);
                        Store::q('INSERT INTO {t}forfaits_clientes (cliente, forfait, nom, prestation, restantes, valeur_seance, recu) VALUES (?,?,?,?,?,?,?)',
                            [$cliente, $f['id'], $f['nom'], $f['prestation'], $f['seances'], $valeurSeance, $recu]);
                    }
                }
                if ($rdvId) Store::q("UPDATE {t}rendezvous SET statut='fait' WHERE id=?", [$rdvId]);
                $pdo->commit();
            } catch (Throwable $e) {
                $pdo->rollBack();
                throw $e;
            }
            return ['id' => $recu, 'numero' => $numero];
        });
    }

    public static function recu_lire(array $d): array
    {
        $r = Store::q('SELECT r.*, c.nom AS cliente_nom FROM {t}recus r LEFT JOIN {t}clientes c ON c.id=r.cliente WHERE r.id=?', [(int) ($d['id'] ?? 0)])->fetch();
        if (!$r) throw new Erreur('introuvable', 404);
        return ['recu' => $r, 'lignes' => Store::q('SELECT libelle, qte, prix, type FROM {t}recu_lignes WHERE recu=? ORDER BY ordre', [$r['id']])->fetchAll(),
            'telephone' => Outils::parametre('telephone'), 'adresse' => Outils::parametre('adresse')];
    }

    /** Clôture d'un jour : reçus et totaux encaissés par mode (hors annulés). */
    public static function caisse_jour(array $d): array
    {
        $j = Outils::date(Outils::texte($d, 'jour', 10));
        $recus = Store::q('SELECT id, numero, quand, total, mode, annule FROM {t}recus WHERE quand>=? AND quand<DATE_ADD(?, INTERVAL 1 DAY) ORDER BY numero', [$j, $j])->fetchAll();
        $totaux = [];
        foreach ($recus as $r) if (!$r['annule']) $totaux[$r['mode']] = ($totaux[$r['mode']] ?? 0) + $r['total'];
        return ['recus' => $recus, 'totaux' => (object) $totaux];
    }

    /** Un reçu n'est jamais supprimé : il est annulé avec un motif, stock et séances sont rendus. */
    public static function recu_annuler(array $d, array $u, array $salon): array
    {
        $motif = Outils::texte($d, 'motif', 200);
        if (mb_strlen($motif) < 3) throw new Erreur('champ');
        return Outils::verrou('lamsa_caisse_' . $salon['code'], function () use ($d, $u, $motif) {
            $r = Store::q('SELECT * FROM {t}recus WHERE id=? AND annule=0', [(int) ($d['id'] ?? 0)])->fetch();
            if (!$r) throw new Erreur('introuvable', 404);
            $pdo = Store::connexionSalon();
            $pdo->beginTransaction();
            try {
                foreach (Store::q('SELECT type, ref, qte FROM {t}recu_lignes WHERE recu=?', [$r['id']])->fetchAll() as $l) {
                    if ($l['type'] === 'produit') self::bouger((int) $l['ref'], 'annulation', (int) $l['qte'], "reçu {$r['numero']}", $u['identifiant']);
                    if ($l['type'] === 'seance') Store::q('UPDATE {t}forfaits_clientes SET restantes=restantes+1 WHERE id=?', [$l['ref']]);
                }
                Store::q('UPDATE {t}forfaits_clientes SET annule=1 WHERE recu=?', [$r['id']]);
                Store::q('UPDATE {t}recus SET annule=1, motif=? WHERE id=?', [$motif, $r['id']]);
                $pdo->commit();
            } catch (Throwable $e) {
                $pdo->rollBack();
                throw $e;
            }
            return [];
        });
    }

    public static function statistiques(array $d): array
    {
        $mois = Outils::texte($d, 'mois', 7);
        Outils::date($mois . '-01');
        $un = fn(string $sql) => (int) Store::q($sql, [$mois])->fetchColumn();
        return [
            'encaisse' => $un("SELECT COALESCE(SUM(total),0) FROM {t}recus WHERE annule=0 AND DATE_FORMAT(quand,'%Y-%m')=?"),
            'recus' => $un("SELECT COUNT(*) FROM {t}recus WHERE annule=0 AND DATE_FORMAT(quand,'%Y-%m')=?"),
            'rdv' => $un("SELECT COUNT(*) FROM {t}rendezvous WHERE statut<>'annule' AND DATE_FORMAT(debut,'%Y-%m')=?"),
            'absences' => $un("SELECT COUNT(*) FROM {t}rendezvous WHERE statut='absent' AND DATE_FORMAT(debut,'%Y-%m')=?"),
            'prestations' => Store::q("SELECT l.nom, COUNT(*) AS n FROM {t}rdv_lignes l JOIN {t}rendezvous r ON r.id=l.rdv
                WHERE r.statut IN ('prevu','confirme','fait') AND DATE_FORMAT(r.debut,'%Y-%m')=? GROUP BY l.nom ORDER BY n DESC LIMIT 5", [$mois])->fetchAll(),
        ];
    }
}
