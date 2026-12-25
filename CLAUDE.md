Lire d'abord docs/NOUVELLE-APPLICATION.md (règles du propriétaire, briques de `rayanem-dev/lib`, contrat avec la vitrine). Logo : `assets/logo-lamsa.webp` (bleu nuit et or, L calligraphié et lotus).

# Lamsa / لمسة : salon de beauté et coiffure (vague 2)

Répondre et écrire les commits en français. Interface FR (source) / EN / AR (RTL). PHP / MySQL multisite comme Mahd et Sijil ; servie sur `https://lamsa.jawladev.com/` (sous-domaine, base, boîte `lamsa@` : créés par le propriétaire). Dépôt privé ; la session « JawlaDev » (vitrine) coordonne et active la fiche à ton annonce « prête pour la vitrine ». Prix et offres : saisis par le propriétaire, jamais inventés ; aucune donnée réelle (clientes !) dans la démo ni les captures ; pas de photo de personne.

## Mission
Gestion de salon de beauté et de coiffure : **agenda et rendez-vous** (par employée, par poste, durées des prestations, détection de conflits, rappels au client), **fiches clientes** (historique des prestations, préférences, allergies / notes, forfaits et cartes de fidélité), **catalogue de prestations et produits**, **caisse et paiements** (espèces / acomptes / reçus numérotés), **commissions des employées**, **stock de produits** (réutiliser la logique de Jard : format universel d'inventaire), statistiques, page de **prise de rendez-vous** en ligne pour les clientes (lien / QR), liste d'attente. Contexte algérien : salons souvent de femmes, séparation des espaces, rendez-vous pris par téléphone / WhatsApp.

## Réutilisation
Briques de `lib` (basdepage, boutoninstaller, naim, themedynamique, sauvegardes multisites, hébergement) ; de Mahd : agenda, abonnements, rappels, paiements, QR (tu n'as peut-être pas accès à ces dépôts : demande-moi les passages utiles). Stock : format d'inventaire de Jard (en cours de définition). Version Android : PWA puis TWA (comme Siraj : dossier `android/`).

## Première tâche (cadrage, sans lourd développement)
Écris `docs/CAHIER-DES-CHARGES.md` (métiers, profils, écrans, modèle de données multisite, rappels, ce qui est à confirmer) puis envoie-moi un résumé court (session_01Gm8azKyuh7KwfEqA8TGYJD) avec tes questions au propriétaire (types de prestations en v1, rappels e-mail / WhatsApp prérédigé / SMS payant, prise de rendez-vous en ligne, commissions, etc.). Rien de lourd avant son accord.

## Code, version et tests
- `web/` est le seul dossier publié. API : `web/api.php` + `web/src/` ; droits vérifiés côté serveur ; le salon est choisi (`Store::useTenant`) avant tout accès.
- `web/vendor/` : briques de `rayanem-dev/lib` copiées telles quelles, ne pas les modifier.
- Traductions : `web/js/i18n.js`, `[fr, en, ar]` ; toute erreur du serveur doit y être.
- Version `AAAA.MM.JJ.n` : `web/version.json`, `web/js/app.js`, `web/js/admin.js`, `android/twa-manifest.json`, entrée en tête de `web/nouveautes.json`.
- Tests sur une base MySQL / MariaDB de TEST (`LAMSA_DB_DSN`, `LAMSA_DB_USER`, `LAMSA_DB_PASS`, `RAZ` = commande qui la vide) : `sh tests/tout.sh`.
- Aide : `web/js/aide.js` est la source ; après modification, `node tools/gen-kb.js` (naim-kb.json).
- Installation : `LAMSA_EDITEUR_MDP=… php web/installer.php <identifiant>`, puis la console `admin.html` crée les salons.
- Rappels automatiques : tâche planifiée toutes les heures sur l'hébergement (`php cron.php`). Nouvelles colonnes : `Store::migrer` (augmenter `SCHEMA`).
- Fusion (règle du propriétaire, 25/12) : chaque livraison est fusionnée sur `main` sans redemander, tests verts d'abord. La publication (workflows) reste manuelle.
- Publication : `.github/workflows/hebergement.yml`, lancement manuel. Android : `android/`.
- Reste à faire avant « prête pour la vitrine » : mise en ligne (accord et secrets du propriétaire), essai sur l'hébergement, kit commercial.
