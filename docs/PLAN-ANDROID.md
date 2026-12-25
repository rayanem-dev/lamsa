# Lamsa : plan Android (PWA puis TWA)

Modèle TWA (Bubblewrap). La configuration est prête dans `android/` ; le workflow « Android (APK d'essai) » construit un APK de débogage sans clé du propriétaire.

## Étape 1 : PWA (lot 1, en cours)
- `manifest.json`, icônes 192 / 512 / maskable, `sw.js` à la racine, bouton « Installer » (`boutoninstaller`).
- Contrôle à 390 px, en FR / EN / AR, clair et sombre.

## Étape 2 : TWA (après la mise en ligne sur `https://lamsa.jawladev.com/`)
Prérequis : site en HTTPS, parcours complet sans erreur, accord du propriétaire.

- `android/twa-manifest.json` (Bubblewrap), version alignée sur le site.
- Identifiant : `com.jawladev.lamsa`.
- `assetlinks.json` généré au déploiement à partir de `android/empreintes.txt`.
- La clé de signature reste hors du dépôt (secrets GitHub) ; le propriétaire la garde.
- Construction de l'APK / AAB par GitHub Actions, déclenchée à la main.
- Une mise à jour du site ne demande pas de nouvel APK.

## À décider par le propriétaire
- Distribution : fichier APK direct, Google Play, ou les deux (compte développeur à son nom).

## Plus tard
Rappels par notification pour le personnel. Rien n'est prévu pour les clientes, qui utilisent la page web de réservation.
