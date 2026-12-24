<?php
declare(strict_types=1);
require_once __DIR__ . '/Store.php';
require_once __DIR__ . '/Api.php';
require_once __DIR__ . '/Demo.php';
require_once dirname(__DIR__) . '/vendor/agenda/Creneaux.php';
require_once __DIR__ . '/Metier.php';
require_once __DIR__ . '/Outils.php';
require_once __DIR__ . '/Accueil.php';
require_once __DIR__ . '/Caisse.php';
require_once __DIR__ . '/Sauvegardes.php';
require_once __DIR__ . '/AdaptateurLamsa.php';
require_once __DIR__ . '/JawlaAdmin.php';
require_once __DIR__ . '/ClientsConsole.php';

function conf(string $cle, mixed $defaut = null): mixed
{
    $v = Store::config()[$cle] ?? null;
    return ($v === null || $v === '') ? $defaut : $v;
}
function version_app(): string
{
    return (string) (json_decode((string) file_get_contents(dirname(__DIR__) . '/version.json'), true)['version'] ?? '');
}
Sauvegardes::hote(new AdaptateurLamsa());
