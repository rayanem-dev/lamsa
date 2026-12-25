<?php
declare(strict_types=1);

/** Horaires, fermetures, rappels, réservation en ligne et liste d'attente. */
final class Accueil
{
    // ---------- horaires et fermetures ----------
    /** @return array<int,?array{0:string,1:string}> par jour (0 = dimanche) ; vide : horaires non réglés. */
    public static function horaires(): array
    {
        return json_decode(Outils::parametre('horaires', '[]'), true) ?: [];
    }

    /** Refuse un rendez-vous hors ouverture. $fin en minutes depuis minuit. */
    public static function ouvert(string $jour, int $debut, int $fin): void
    {
        if (Store::q('SELECT 1 FROM {t}fermetures WHERE debut<=? AND fin>=?', [$jour, $jour])->fetch()) throw new Erreur('ferme', 409);
        $h = self::horaires();
        if (!$h) return;
        $p = $h[(int) date('w', strtotime($jour))] ?? null;
        if (!$p) throw new Erreur('ferme', 409);
        [$o, $f] = array_map(self::minutes(...), $p);
        if ($debut < $o || $fin > $f) throw new Erreur('hors_horaires', 409);
    }

    public static function minutes(string $h): int
    {
        return (int) substr($h, 0, 2) * 60 + (int) substr($h, 3, 2);
    }

    public static function reglages(array $d, array $u): array
    {
        $r = ['horaires' => (object) self::horaires(), 'fermetures' => Store::q('SELECT * FROM {t}fermetures WHERE fin>=? ORDER BY debut', [Outils::maintenant()->format('Y-m-d')])->fetchAll(),
            'reservation' => Outils::parametre('reservation') === '1', 'rappels_auto' => Outils::parametre('rappels_auto') === '1',
            'sms_actif' => Outils::parametre('sms_actif') === '1', 'sms_url' => Outils::parametre('sms_url'),
            'sms_jeton_defini' => Outils::parametre('sms_jeton') !== '', 'acompte_regle' => Outils::parametre('acompte_regle')];
        return $r;
    }

    public static function reglages_enregistrer(array $d, array $u, array $salon): array
    {
        $h = [];
        for ($j = 0; $j < 7; $j++) {
            $o = Outils::texte($d, "o$j", 5);
            $f = Outils::texte($d, "f$j", 5);
            if ($o === '' && $f === '') { $h[$j] = null; continue; }
            if (Outils::heure($o) >= Outils::heure($f)) throw new Erreur('champ');
            $h[$j] = [$o, $f];
        }
        $aucun = !array_filter($h);
        $reservation = !empty($d['reservation']);
        if ($reservation && $aucun) throw new Erreur('horaires_requis');
        $sms = !empty($d['sms_actif']);
        $url = Outils::texte($d, 'sms_url', 200);
        if ($salon['code'] === 'demo' && ($sms || $url !== '')) throw new Erreur('demo', 403);
        if (($sms || $url !== '') && !Outils::urlSms($url)) throw new Erreur('sms_url_invalide');
        Outils::regler('horaires', $aucun ? '[]' : json_encode($h));
        Outils::regler('reservation', $reservation ? '1' : '0');
        Outils::regler('rappels_auto', empty($d['rappels_auto']) ? '0' : '1');
        Outils::regler('sms_actif', $sms ? '1' : '0');
        Outils::regler('sms_url', $url);
        if (($d['sms_jeton'] ?? '') !== '') Outils::regler('sms_jeton', Outils::texte($d, 'sms_jeton', 300));
        Outils::regler('acompte_regle', Outils::texte($d, 'acompte_regle', 300));
        return [];
    }

    public static function fermeture_ajouter(array $d): array
    {
        $a = Outils::date(Outils::texte($d, 'debut', 10));
        $b = Outils::date(Outils::texte($d, 'fin', 10) ?: $a);
        if ($b < $a) throw new Erreur('champ');
        Store::q('INSERT INTO {t}fermetures (debut, fin, motif) VALUES (?,?,?)', [$a, $b, Outils::texte($d, 'motif', 100)]);
        return [];
    }

    public static function fermeture_retirer(array $d): array
    {
        Store::q('DELETE FROM {t}fermetures WHERE id=?', [(int) ($d['id'] ?? 0)]);
        return [];
    }

    // ---------- rappels automatiques (tâche planifiée) ----------
    /** Rendez-vous des 24 prochaines heures, pas encore rappelés, pour les clientes d'accord. */
    public static function envoyerRappels(array $salon): int
    {
        if (Outils::parametre('rappels_auto') !== '1') return 0;
        $m = Outils::maintenant();
        $rdvs = Store::q("SELECT r.id, r.debut, c.nom, c.email, c.telephone FROM {t}rendezvous r JOIN {t}clientes c ON c.id=r.cliente
            WHERE r.statut IN ('prevu','confirme') AND r.rappel_envoye IS NULL AND c.rappels=1 AND r.debut>? AND r.debut<=?",
            [$m->format('Y-m-d H:i:s'), $m->modify('+24 hours')->format('Y-m-d H:i:s')])->fetchAll();
        $n = 0;
        foreach ($rdvs as $r) {
            $q = date('d/m H:i', strtotime($r['debut']));
            $texte = "Bonjour {$r['nom']}, rappel : rendez-vous le $q chez {$salon['nom']}.\n"
                . "مرحبا {$r['nom']}، تذكير بموعدك يوم $q لدى {$salon['nom']}.\n";
            $envoye = $r['email'] !== '' && Outils::courriel($r['email'], $salon['nom'], $texte);
            $envoye = ($r['telephone'] !== '' && Outils::sms($r['telephone'], $texte)) || $envoye;
            if ($envoye) { Store::q('UPDATE {t}rendezvous SET rappel_envoye=? WHERE id=?', [$m->format('Y-m-d H:i:s'), $r['id']]); $n++; }
        }
        return $n;
    }

    // ---------- réservation en ligne (sans compte) ----------
    /** Choisit le salon d'une page publique ; refuse tout salon qui n'a pas ouvert la réservation. */
    private static function salonPublic(array $d): array
    {
        $code = strtolower(Outils::texte($d, 'salon', 16));
        $s = Store::codeValide($code) && $code !== 'demo' ? Store::ms('SELECT * FROM _ms_salons WHERE code=?', [$code])->fetch() : false;
        if (!$s) throw new Erreur('reservation_fermee', 404);
        Store::useTenant($s);
        Store::migrer();
        if ($s['statut'] === 'suspendu' || Api::lectureSeule($s) || Outils::parametre('reservation') !== '1') throw new Erreur('reservation_fermee', 404);
        return $s;
    }

    public static function public_info(array $d): array
    {
        $s = self::salonPublic($d);
        return ['nom' => $s['nom'], 'prestations' => Store::q('SELECT id, nom, duree, prix FROM {t}prestations WHERE actif=1 ORDER BY nom')->fetchAll()];
    }

    /** Heures (pas de 30 minutes) où au moins une employée est libre. Aucun nom, ni d'employée ni de cliente. */
    private static function libres(string $jour, array $presta): array
    {
        $h = self::horaires()[(int) date('w', strtotime($jour))] ?? null;
        $m = Outils::maintenant();
        if (!$h || $jour < $m->format('Y-m-d') || $jour > $m->modify('+60 days')->format('Y-m-d')
            || Store::q('SELECT 1 FROM {t}fermetures WHERE debut<=? AND fin>=?', [$jour, $jour])->fetch()) return [];
        [$o, $f] = array_map(self::minutes(...), $h);
        $occupe = [];
        foreach (Store::q('SELECT id FROM {t}utilisateurs WHERE actif=1') as $e) $occupe[$e['id']] = [];
        $rdvs = Store::q("SELECT id, employee, debut FROM {t}rendezvous WHERE statut NOT IN ('annule','absent') AND debut>=? AND debut<DATE_ADD(?, INTERVAL 1 DAY)", [$jour, $jour])->fetchAll();
        foreach ($rdvs as $r) {
            if (!isset($occupe[$r['employee']])) continue;
            $l = Store::q('SELECT duree, pose_debut, pose FROM {t}rdv_lignes WHERE rdv=? ORDER BY ordre', [$r['id']])->fetchAll();
            array_push($occupe[$r['employee']], ...Creneaux::occupation(self::minutes(substr($r['debut'], 11, 5)), $l)[0]);
        }
        $min = $jour === $m->format('Y-m-d') ? self::minutes($m->format('H:i')) + 60 : 0;
        $libres = [];
        for ($t = $o; $t + $presta['duree'] <= $f; $t += 30) {
            if ($t < $min) continue;
            [$besoin] = Creneaux::occupation($t, [$presta]);
            foreach ($occupe as $pris) {
                if (!Creneaux::chevauche($besoin, $pris)) { $libres[] = sprintf('%02d:%02d', intdiv($t, 60), $t % 60); break; }
            }
        }
        return $libres;
    }

    private static function prestationPublique(array $d): array
    {
        $p = Store::q('SELECT * FROM {t}prestations WHERE id=? AND actif=1', [(int) ($d['prestation'] ?? 0)])->fetch();
        if (!$p) throw new Erreur('champ');
        return $p;
    }

    public static function public_creneaux(array $d): array
    {
        self::salonPublic($d);
        return ['heures' => self::libres(Outils::date(Outils::texte($d, 'jour', 10)), self::prestationPublique($d))];
    }

    public static function public_demander(array $d, string $ip): array
    {
        $s = self::salonPublic($d);
        $nom = Outils::texte($d, 'nom', 80);
        $tel = preg_replace('/[^\d+]/', '', Outils::texte($d, 'telephone', 30));
        $email = Outils::texte($d, 'email', 120);
        if (mb_strlen($nom) < 2 || strlen($tel) < 9 || ($email !== '' && !filter_var($email, FILTER_VALIDATE_EMAIL))) throw new Erreur('champ');
        $jour = Outils::date(Outils::texte($d, 'jour', 10));
        $heure = Outils::heure(Outils::texte($d, 'heure', 5));
        $p = self::prestationPublique($d);
        if (!in_array($heure, self::libres($jour, $p), true)) throw new Erreur('creneau_pris', 409);
        // Limites contre les abus : par adresse et par numéro (5 demandes par tranche de 15 minutes).
        foreach (["resa|$ip", "resa|{$s['code']}|$tel"] as $c) Api::compter(Api::frein($c));
        if ((int) Store::q("SELECT COUNT(*) FROM {t}demandes WHERE statut='nouveau'")->fetchColumn() >= 200) throw new Erreur('trop_essais', 429);
        Store::q('INSERT INTO {t}demandes (nom, telephone, email, prestation, jour, heure, cree) VALUES (?,?,?,?,?,?,NOW())', [$nom, $tel, $email, $p['id'], $jour, $heure]);
        return [];
    }

    // ---------- côté salon ----------
    public static function demandes(): array
    {
        return ['demandes' => Store::q("SELECT d.id, d.nom, d.telephone, d.jour, d.heure, p.nom AS prestation FROM {t}demandes d
            JOIN {t}prestations p ON p.id=d.prestation WHERE d.statut='nouveau' AND d.jour>=? ORDER BY d.jour, d.heure", [Outils::maintenant()->format('Y-m-d')])->fetchAll()];
    }

    private static function demande(array $d): array
    {
        $x = Store::q("SELECT * FROM {t}demandes WHERE id=? AND statut='nouveau'", [(int) ($d['id'] ?? 0)])->fetch();
        if (!$x) throw new Erreur('introuvable', 404);
        return $x;
    }

    /** Le salon confirme : il choisit l'employée, le rendez-vous est créé avec les mêmes contrôles que les autres. */
    public static function demande_accepter(array $d, array $u, array $salon): array
    {
        $x = self::demande($d);
        $c = Store::q('SELECT id FROM {t}clientes WHERE telephone=? AND efface=0 AND nom=?', [$x['telephone'], $x['nom']])->fetchColumn();
        $nouvelle = !$c;
        if ($nouvelle) {
            Store::q('INSERT INTO {t}clientes (nom, telephone, email, rappels) VALUES (?,?,?,1)', [$x['nom'], $x['telephone'], $x['email']]);
            $c = Store::dernierId();
        }
        try {
            $r = Metier::rdv_creer(['cliente' => $c, 'employee' => $d['employee'] ?? 0, 'poste' => $d['poste'] ?? 0, 'jour' => $x['jour'],
                'heure' => substr($x['heure'], 0, 5), 'prestations' => [$x['prestation']]], $u, $salon);
        } catch (Erreur $e) {
            if ($nouvelle) Store::q('DELETE FROM {t}clientes WHERE id=?', [$c]);
            throw $e;
        }
        Store::q("UPDATE {t}rendezvous SET statut='confirme' WHERE id=?", [$r['id']]);
        Store::q("UPDATE {t}demandes SET statut='acceptee' WHERE id=?", [$x['id']]);
        return $r;
    }

    public static function demande_refuser(array $d): array
    {
        Store::q("UPDATE {t}demandes SET statut='refusee' WHERE id=?", [self::demande($d)['id']]);
        return [];
    }

    // ---------- liste d'attente ----------
    public static function attente(): array
    {
        return ['attente' => Store::q("SELECT a.id, a.jour, a.note, c.nom AS cliente, c.telephone, p.nom AS prestation FROM {t}attente a
            JOIN {t}clientes c ON c.id=a.cliente LEFT JOIN {t}prestations p ON p.id=a.prestation WHERE c.efface=0 AND (a.jour IS NULL OR a.jour>=?) ORDER BY a.jour, a.id",
            [Outils::maintenant()->format('Y-m-d')])->fetchAll()];
    }

    public static function attente_ajouter(array $d): array
    {
        $c = (int) ($d['cliente'] ?? 0);
        if (!Store::q('SELECT 1 FROM {t}clientes WHERE id=? AND efface=0', [$c])->fetch()) throw new Erreur('champ');
        $j = Outils::texte($d, 'jour', 10);
        Store::q('INSERT INTO {t}attente (cliente, prestation, jour, note) VALUES (?,?,?,?)',
            [$c, (int) ($d['prestation'] ?? 0) ?: null, $j === '' ? null : Outils::date($j), Outils::texte($d, 'note', 200)]);
        return [];
    }

    public static function attente_retirer(array $d): array
    {
        Store::q('DELETE FROM {t}attente WHERE id=?', [(int) ($d['id'] ?? 0)]);
        return [];
    }
}
