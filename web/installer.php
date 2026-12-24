<?php
// Installation : php installer.php <identifiant_editeur> (ou POST avec la clé d'installation)
// Le mot de passe est lu dans la variable LAMSA_EDITEUR_MDP (jamais en argument).
declare(strict_types=1);
require __DIR__ . '/src/Store.php';
require __DIR__ . '/src/Api.php';

header('Content-Type: text/plain; charset=utf-8');
$web = PHP_SAPI !== 'cli';
if ($web) {
    // Sur l'hébergement sans terminal : requête POST avec la clé d'installation, une seule fois.
    $cle = (string) (Store::config()['install_key'] ?? '');
    if (($_SERVER['REQUEST_METHOD'] ?? '') !== 'POST' || strlen($cle) < 16 || !hash_equals($cle, (string) ($_POST['cle'] ?? ''))) {
        http_response_code(404);
        exit;
    }
}
$id = strtolower(trim((string) ($web ? ($_POST['identifiant'] ?? '') : ($argv[1] ?? ''))));
$mdp = (string) ($web ? ($_POST['mdp'] ?? '') : getenv('LAMSA_EDITEUR_MDP'));
Store::installerCommun();
if (Store::ms('SELECT COUNT(*) FROM _ms_editeur')->fetchColumn() > 0) exit("Déjà installé.\n");
if (!preg_match('/^[a-z0-9._-]{3,40}$/', $id) || strlen($mdp) < 10) exit("Identifiant ou mot de passe (10 caractères) manquant.\n");
Store::ms('INSERT INTO _ms_editeur VALUES (?,?)', [$id, password_hash($mdp, PASSWORD_DEFAULT)]);
echo "Installé.\n";
