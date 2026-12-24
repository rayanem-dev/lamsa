<?php
// À copier en config.php (jamais dans le dépôt). Sans ce fichier, les variables d'environnement LAMSA_* sont lues.
return [
    'dsn' => 'mysql:host=localhost;dbname=NOM_BASE;charset=utf8mb4',
    'user' => '',
    'pass' => '',
    'install_key' => '',   // clé d'installation, 16 caractères au moins
];
