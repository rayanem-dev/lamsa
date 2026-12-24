<?php
declare(strict_types=1);

/** Démonstration « demo / demo » (salon fictif), remise à zéro à la première connexion de chaque jour. */
final class Demo
{
    public static function preparer(): void
    {
        $jour = (new DateTime('now', new DateTimeZone('Africa/Algiers')))->format('Y-m-d');
        $s = Store::ms("SELECT debut FROM _ms_salons WHERE code='demo'")->fetch();
        if ($s && $s['debut'] === $jour) return;

        Store::useTenant(['code' => 'demo', 'base' => '']);
        Store::migrer();
        foreach (['sessions', ...array_diff(AdaptateurLamsa::TABLES, [])] as $t) Store::q('DELETE FROM {t}' . $t);
        Store::q("REPLACE INTO {t}parametres VALUES ('schema', '3')");
        $mdp = password_hash('demo', PASSWORD_DEFAULT);
        foreach ([['demo', 'Amina (démo)', 'gerante'], ['demo-reception', 'Sara (démo)', 'reception'], ['demo-employee', 'Lina (démo)', 'employee']] as [$id, $nom, $role]) {
            Store::q('INSERT INTO {t}utilisateurs (identifiant, nom, role, mdp, doit_changer) VALUES (?,?,?,?,0)', [$id, $nom, $role, $mdp]);
        }
        Store::q("INSERT INTO {t}espaces (nom) VALUES ('Espace coiffure'), ('Espace esthétique')");
        // Aucun prix ni numéro de téléphone : rien qui puisse passer pour réel.
        Store::q("INSERT INTO {t}prestations (categorie, nom, duree, pose_debut, pose) VALUES
            ('coiffure', 'Coupe et brushing', 45, 0, 0), ('coiffure', 'Coloration', 90, 30, 30), ('onglerie', 'Manucure', 30, 0, 0)");
        Store::q("INSERT INTO {t}clientes (nom, allergies) VALUES ('Cliente exemple A', ''), ('Cliente exemple B', 'Ammoniaque')");
        $emp = (int) Store::q("SELECT id FROM {t}utilisateurs WHERE identifiant='demo-employee'")->fetchColumn();
        $cli = (int) Store::q('SELECT MIN(id) FROM {t}clientes')->fetchColumn();
        $p = (int) Store::q('SELECT MIN(id) FROM {t}prestations')->fetchColumn();
        Store::q('INSERT INTO {t}rendezvous (cliente, employee, debut, fin) VALUES (?,?,?,?)', [$cli, $emp, "$jour 10:00:00", "$jour 10:45:00"]);
        Store::q("INSERT INTO {t}rdv_lignes VALUES (?, 0, ?, 'Coupe et brushing', 45, 0, 0, NULL)", [Store::dernierId(), $p]);
        $autre = (int) Store::q("SELECT id FROM {t}utilisateurs WHERE identifiant='demo'")->fetchColumn();
        foreach ([[$emp, '11:00', '12:30', 'Coloration', 90, 30, 30], [$autre, '11:30', '12:00', 'Manucure', 30, 0, 0]] as [$e, $de, $a, $nom, $d, $pd, $pose]) {
            Store::q('INSERT INTO {t}rendezvous (cliente, employee, debut, fin) VALUES (?,?,?,?)', [$cli + 1, $e, "$jour $de:00", "$jour $a:00"]);
            Store::q('INSERT INTO {t}rdv_lignes VALUES (?, 0, (SELECT id FROM {t}prestations WHERE nom=?), ?, ?, ?, ?, NULL)', [Store::dernierId(), $nom, $nom, $d, $pd, $pose]);
        }
        Store::q("INSERT INTO {t}produits (nom, unite, seuil, quantite) VALUES ('Shampoing', 'flacon', 3, 12), ('Teinture', 'tube', 5, 4)");
        Store::ms("REPLACE INTO _ms_salons (code, nom, statut, type, debut, cree) VALUES ('demo', 'Salon de démonstration', 'actif', 'gratuit', ?, NOW())", [$jour]);
    }
}
