<?php
// Routeur de « php -S » : reproduit la réécriture de .htaccess pour /jawla-admin/v1/… (tests seulement).
if (str_starts_with((string) parse_url($_SERVER['REQUEST_URI'], PHP_URL_PATH), '/jawla-admin/v1/')) {
    require __DIR__ . '/../web/jawla-admin.php';
    return true;
}
return false;
