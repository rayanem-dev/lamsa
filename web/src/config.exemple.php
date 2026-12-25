<?php
// À copier en config.php (jamais dans le dépôt). Sans ce fichier, les variables d'environnement LAMSA_* sont lues.
return [
    'dsn' => 'mysql:host=localhost;dbname=NOM_BASE;charset=utf8mb4',
    'user' => '',
    'pass' => '',
    'install_key' => '',      // clé d'installation, 16 caractères au moins
    'jawla_admin_key' => '',  // clé de la console JawlaDev, 32 caractères au moins
    'backup_key' => '',       // clé de chiffrement des sauvegardes, 32 caractères au moins
    'cron_key' => '',         // pour appeler cron.php par le web (16 caractères au moins)
    'data_dir' => '',         // dossier des données, de préférence hors du site (vide : web/data)
    'app_url' => 'https://lamsa.jawladev.com',
    'mail_from' => 'lamsa@jawladev.com',
];
