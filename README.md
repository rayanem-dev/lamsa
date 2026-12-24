# Lamsa / لمسة : salon de beauté et coiffure

Application de l'écosystème JawlaDev. Voir `CLAUDE.md`.

Cahier des charges : `docs/CAHIER-DES-CHARGES.md`. Maquette : `docs/maquette/index.html`.

## Mise en ligne (propriétaire)

1. Créer le sous-domaine `lamsa.jawladev.com`, la base MySQL et la boîte `lamsa@jawladev.com`.
2. Saisir les secrets GitHub et la variable `FTP_DIR` (liste en tête de `.github/workflows/hebergement.yml`), puis lancer le workflow « hébergement ».
3. Installer l'éditeur (`web/installer.php`), créer les salons dans `admin.html`.
4. Ajouter la tâche planifiée horaire des rappels : `php cron.php`.

## Kit commercial

`kit/` : manuel, présentation, flyer A5, dépliant A4 et e-mails FR / EN / AR, construits par `node tools/kit.js` (base de TEST, Playwright, python-pptx). Aucun prix ni numéro personnel.
