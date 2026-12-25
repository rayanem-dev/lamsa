<?php
declare(strict_types=1);

/** Ce qui est propre à Lamsa pour la brique « sauvegardes » (le cœur, Sauvegardes.php, est copié tel quel). */
final class AdaptateurLamsa implements SauvegardesHote
{
    /** Tables d'un salon, sauvegardées et restaurées (jamais les sessions). */
    public const TABLES = ['utilisateurs', 'parametres', 'espaces', 'journal', 'postes', 'prestations', 'clientes', 'rendezvous', 'rdv_lignes',
        'fermetures', 'demandes', 'attente', 'produits', 'mouvements_stock', 'forfaits', 'forfaits_clientes', 'recus', 'recu_lignes', 'commission_regles'];

    public function application(): string { return 'lamsa'; }
    public function version(): string { return version_app(); }
    public function schema(): int { return 3; }

    public function espaces(): array
    {
        $o = ['ADMIN' => ['code' => 'ADMIN', 'nom' => 'Éditeur', 'prefixe' => '', 'portee' => 'editeur']];
        foreach (Store::ms("SELECT code, nom FROM _ms_salons WHERE code<>'demo' ORDER BY code") as $s) {
            $c = strtoupper($s['code']);
            $o[$c] = ['code' => $c, 'nom' => $s['nom'], 'prefixe' => $s['code'], 'portee' => 'espace'];
        }
        return $o;
    }

    private function choisir(array $espace): void
    {
        Store::useTenant(Store::ms('SELECT * FROM _ms_salons WHERE code=?', [$espace['prefixe']])->fetch());
    }

    public function exporter(array $espace): array
    {
        if ($espace['portee'] === 'editeur') return ['editeur' => Store::ms('SELECT * FROM _ms_editeur')->fetchAll()];
        $this->choisir($espace);
        $t = [];
        foreach (self::TABLES as $n) $t[$n] = Store::q('SELECT * FROM {t}' . $n)->fetchAll();
        return ['tables' => $t];
    }

    public function importer(array $espace, array $contenu): array
    {
        if ($espace['portee'] === 'editeur') {
            $tables = ['_ms_editeur' => $contenu['editeur'] ?? []];
            $pdo = Store::principale();
            $executer = fn(string $sql, array $p = []) => Store::ms($sql, $p);
        } else {
            $this->choisir($espace);
            $tables = [];
            foreach (self::TABLES as $n) $tables['{t}' . $n] = $contenu['tables'][$n] ?? [];
            $pdo = Store::connexionSalon();
            $executer = fn(string $sql, array $p = []) => Store::q($sql, $p);
        }
        $lignes = 0;
        $pdo->beginTransaction(); // que des DELETE / INSERT : tout ou rien
        try {
            foreach ($tables as $table => $donnees) {
                $executer("DELETE FROM $table");
                foreach ($donnees as $l) {
                    $cols = array_keys($l);
                    foreach ($cols as $c) if (!preg_match('/^[a-z_]+$/', $c)) throw new RuntimeException('colonne invalide');
                    $executer("INSERT INTO $table (" . implode(',', $cols) . ') VALUES (' . implode(',', array_fill(0, count($cols), '?')) . ')', array_values($l));
                    $lignes++;
                }
            }
            if ($espace['portee'] !== 'editeur') $executer('DELETE FROM {t}sessions');
            $pdo->commit();
        } catch (Throwable $e) {
            $pdo->rollBack();
            throw $e;
        }
        return ['tables' => count($tables), 'lignes' => $lignes];
    }

    public function exclusif(callable $f)
    {
        if ((int) Store::ms("SELECT GET_LOCK('lamsa_sauvegarde', 20)")->fetchColumn() !== 1) throw new RuntimeException('verrou occupé');
        try { return $f(); } finally { Store::ms("SELECT RELEASE_LOCK('lamsa_sauvegarde')"); }
    }

    public function nomsConfirmation(array $espace): array { return []; }
    public function dossierDonnees(): string { return Store::dossierDonnees(); }
    public function urlBase(): string { return rtrim((string) conf('app_url', 'https://lamsa.jawladev.com'), '/'); }
    public function cleConfiguree(): string { return (string) conf('backup_key', ''); }
}
