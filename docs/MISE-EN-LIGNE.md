# Mise en ligne de Lamsa (gestes du propriétaire)

Aucune valeur ci-dessous ne va dans le dépôt ni dans une conversation.

## 1. Hébergement (cPanel)
1. Sous-domaine `lamsa.jawladev.com`, certificat SSL actif, PHP 8.3 (extensions `pdo_mysql`, `curl`, `mbstring`, `openssl`).
2. Base MySQL et son utilisateur, avec tous les droits sur cette base.
3. Boîte `lamsa@jawladev.com` (expéditeur des rappels).

## 2. GitHub (Settings → Secrets and variables → Actions)

| Secret | Contenu |
|---|---|
| `FTP_USERNAME`, `FTP_PASSWORD` | compte FTP de l'hébergement |
| `DB_NAME`, `DB_USER`, `DB_PASSWORD` | la base créée ci-dessus |
| `DB_HOST` | facultatif (`localhost` par défaut) |
| `INSTALL_KEY` | 16 caractères aléatoires au moins |
| `JAWLA_ADMIN_KEY` | 32 au moins ; la même dans la console JawlaDev |
| `BACKUP_KEY` | 32 au moins ; **à conserver** : sans elle les sauvegardes sont illisibles |
| `CRON_KEY` | facultatif, 16 au moins (appel des rappels par le web) |

Variable (onglet « Variables ») : `FTP_DIR`, le dossier web du sous-domaine, terminé par `/`.

## 3. Publier
Actions → « Publier sur lamsa.jawladev.com (FTPS) » → Run workflow. Le workflow sauvegarde, envoie, puis vérifie `index.html` (case « sans sauvegarde » : seulement si la sauvegarde est elle-même en panne), , la fermeture de `src/` et la réponse de l'API.

## 4. Installer (juste après la première publication, une seule fois)
Depuis votre ordinateur (la commande demande les valeurs sans les afficher) :

```bash
read -rsp "INSTALL_KEY : " CLE; echo; read -rp "Identifiant éditeur : " ID; read -rsp "Mot de passe (10 caractères au moins) : " MDP; echo
curl -sS https://lamsa.jawladev.com/installer.php --data-urlencode "cle=$CLE" --data-urlencode "identifiant=$ID" --data-urlencode "mdp=$MDP"
```

Puis `https://lamsa.jawladev.com/admin.html` : créer les salons. Tant que l'application n'est pas installée, la publication passe sans sauvegarde préalable (avertissement).

## 5. Rappels automatiques
Tâche planifiée cPanel, toutes les heures : `php /home/<compte>/<dossier du site>/cron.php`.

## 6. Android (plus tard)
- APK d'essai : Actions → « Android (APK d'essai) » (artefact `lamsa-apk-essai`), sans clé ; il n'ouvre le site qu'une fois en ligne.
- APK signé : créer la clé (`android/README.md`), les secrets `ANDROID_KEYSTORE_B64`, `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS`, `ANDROID_KEY_PASSWORD`, ajouter l'empreinte dans `android/empreintes.txt`, republier le site, puis lancer « Android (paquet signé) ».

## 7. Après
- Essayer sur le site : connexion, rendez-vous, encaissement, réservation en ligne, réception d'un rappel par e-mail.
- Saisir les prix et les offres ; fiche à activer dans la console JawlaDev.
- Repasser le dépôt en **privé**. Attention : les extraits de référence retirés le 25/12 (dont du code de Mahd) restent visibles dans l'historique git tant qu'il est public.
