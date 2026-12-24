<?php
declare(strict_types=1);
require __DIR__ . '/src/Store.php';
require __DIR__ . '/src/Api.php';

header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');
header('X-Content-Type-Options: nosniff');

try {
    if (($_SERVER['REQUEST_METHOD'] ?? '') !== 'POST') throw new Erreur('action_inconnue', 405);
    if (!str_starts_with($_SERVER['CONTENT_TYPE'] ?? '', 'application/json')) throw new Erreur('champ', 415);
    $d = json_decode((string) file_get_contents('php://input', false, null, 0, 20000), true);
    if (!is_array($d) || !is_string($d['action'] ?? null)) throw new Erreur('champ');
    $r = Api::repondre($d['action'], $d, (string) ($_SERVER['HTTP_X_LAMSA_JETON'] ?? ''), (string) ($_SERVER['REMOTE_ADDR'] ?? ''));
    echo json_encode(['ok' => true] + $r, JSON_UNESCAPED_UNICODE);
} catch (Erreur $e) {
    http_response_code($e->http);
    echo json_encode(['ok' => false, 'erreur' => $e->cle]);
} catch (Throwable $e) {
    error_log('lamsa : ' . $e->getMessage());
    http_response_code(500);
    echo json_encode(['ok' => false, 'erreur' => 'serveur']);
}
