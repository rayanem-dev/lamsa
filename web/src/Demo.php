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
        Store::installerSalon();
        foreach (['sessions', 'utilisateurs', 'parametres', 'espaces', 'journal'] as $t) Store::q('DELETE FROM {t}' . $t);
        $mdp = password_hash('demo', PASSWORD_DEFAULT);
        foreach ([['demo', 'Amina (démo)', 'gerante'], ['demo-reception', 'Sara (démo)', 'reception'], ['demo-employee', 'Lina (démo)', 'employee']] as [$id, $nom, $role]) {
            Store::q('INSERT INTO {t}utilisateurs (identifiant, nom, role, mdp, doit_changer) VALUES (?,?,?,?,0)', [$id, $nom, $role, $mdp]);
        }
        Store::q("INSERT INTO {t}espaces (nom) VALUES ('Espace coiffure'), ('Espace esthétique')");
        Store::ms("REPLACE INTO _ms_salons (code, nom, statut, type, debut, cree) VALUES ('demo', 'Salon de démonstration', 'actif', 'gratuit', ?, NOW())", [$jour]);
    }
}
