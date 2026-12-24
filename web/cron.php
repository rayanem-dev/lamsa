<?php
// Rappels automatiques. Tâche planifiée de l'hébergement, toutes les heures : php cron.php
// Sans terminal : requête POST « cle=<cron_key> ».
declare(strict_types=1);
require __DIR__ . '/src/boot.php';
header('Content-Type: text/plain; charset=utf-8');
if (PHP_SAPI !== 'cli') {
    $cle = (string) conf('cron_key', '');
    if (($_SERVER['REQUEST_METHOD'] ?? '') !== 'POST' || strlen($cle) < 16 || !hash_equals($cle, (string) ($_POST['cle'] ?? ''))) {
        http_response_code(404);
        exit;
    }
}
$total = 0;
foreach (Store::ms("SELECT * FROM _ms_salons WHERE code<>'demo' AND statut<>'suspendu'")->fetchAll() as $salon) {
    try {
        if (Api::lectureSeule($salon)) continue;
        Store::useTenant($salon);
        Store::migrer();
        $total += Outils::verrou('lamsa_rappels_' . $salon['code'], fn() => Accueil::envoyerRappels($salon));
    } catch (Throwable $e) {
        error_log('lamsa rappels ' . $salon['code'] . ' : ' . $e->getMessage());
    }
}
echo "Rappels envoyés : $total\n";
