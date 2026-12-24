# Lamsa / لمسة : cahier des charges (cadrage)

Statut : validé. Réponses du propriétaire du 24/12, transmises par la session JawlaDev (§9). Développement lancé par lots (§10).

## 1. Objet

Gestion d'un salon de beauté et de coiffure : rendez-vous, clientes, prestations, caisse, commissions, stock, réservation en ligne. Contexte algérien : salons souvent réservés aux femmes, espaces parfois séparés, rendez-vous pris surtout par téléphone et WhatsApp.

Application PHP / MySQL multisite, interface FR (source) / EN / AR (droite à gauche), servie sur `https://lamsa.jawladev.com/`, utilisable sur téléphone (390 px), installable (PWA, puis Android par TWA).

## 2. Métiers couverts

Coiffure, esthétique (visage, épilation), onglerie, maquillage, soins du corps et hammam, forfaits mariée. Chaque salon crée ses propres catégories et prestations. La v1 propose coiffure, esthétique, onglerie et maquillage ; hammam et forfaits mariée viennent ensuite. Aucun prix prérempli.

## 3. Profils

| Profil | Peut |
|---|---|
| Gérante | Tout le salon : réglages, équipe, prix, caisse, commissions, statistiques, sauvegardes |
| Réception | Agenda, fiches clientes, encaissements, reçus, liste d'attente, rappels |
| Employée | Son agenda, la fiche de la cliente qu'elle reçoit, ses commissions |
| Cliente (sans compte) | Réserver, confirmer ou annuler par un lien personnel |
| Éditeur (JawlaDev) | Console distincte : salons, licences, évaluations ; aucune donnée métier |

## 4. Écrans

1. Connexion, avec le seul lien « Pas encore client ? Essayer gratuitement ».
2. Accueil : rendez-vous du jour, encaissements, alertes (stock bas, rappels à envoyer).
3. Agenda : jour et semaine, colonnes par employée ou par poste, filtre par espace.
4. Rendez-vous : cliente, prestations enchaînées, durée calculée, employée, poste, acompte.
5. Clientes : liste, fiche (historique, préférences, allergies et notes, forfaits, fidélité).
6. Prestations et produits.
7. Caisse : encaissement, remise, reçu numéroté imprimable ou partageable, clôture du jour.
8. Commissions : calcul par période et par employée.
9. Stock : entrées, sorties, inventaire, seuils.
10. Liste d'attente.
11. Statistiques : chiffre d'affaires, prestations, occupation, absences.
12. Réglages : horaires, fermetures, espaces, postes, équipe, rappels, réservation, QR.
13. Page publique de réservation : prestation, créneau libre, nom et téléphone.
14. Console de l'éditeur.

## 5. Règles de gestion

- **Conflits** : une employée et un poste ne peuvent pas être réservés deux fois sur le même créneau. Le contrôle est fait côté serveur, dans une transaction.
- **Durées** : durée de la prestation, plus un temps de battement facultatif. Un temps de pose peut libérer l'employée, qui prend alors une autre cliente (réglable par prestation).
- **Reçus** : numérotation continue par salon ; un reçu n'est jamais supprimé, il est annulé avec un motif.
- **Acomptes** : rattachés au rendez-vous, déduits à l'encaissement. L'acompte est facultatif ; le salon choisit la règle en cas d'absence.
- **Commissions** : taux en pourcentage par employée (taux par défaut), avec exception par prestation ; montant fixe possible par prestation. Calcul sur le prix net (après remise), figé à l'encaissement, versé selon la période choisie par le salon. Tableau par employée et par mois.
- **Montants** : en dinars, saisis par le salon.

## 6. Rappels et réservation

Pour la v1 :

- **WhatsApp prérédigé** : un bouton ouvre le message prêt, que la réception envoie. Sans coût d'envoi.
- **E-mail** automatique si la cliente en a donné un.
- **SMS** : option désactivée par défaut, fournisseur configurable par le salon, activable plus tard. Aucun fournisseur ni coût n'est prérempli.

Réservation en ligne par lien ou QR : la demande reste « à confirmer » jusqu'à la validation par le salon. Protection contre les abus : limite par numéro et par adresse IP. La page n'affiche jamais les noms des autres clientes.

## 7. Modèle de données multisite

Modèle commun aux applications JawlaDev, communiqué par la session JawlaDev (code de Mahd non relu, à confirmer au démarrage) :

- un salon = ses propres tables préfixées (`_t_<code>_`) ou sa propre base, au choix ;
- annuaire des salons et licences dans des tables `_ms_*` de la base principale ;
- console éditeur distincte (`admin.php`, compte suprême séparé) ;
- le salon est choisi avant tout accès aux données (`Store::useTenant()`), d'après le code de connexion puis le jeton (`code.jeton`) ;
- lecture seule pendant la période de grâce de la licence ;
- la console JawlaDev ne lit que des statistiques de licence par `/jawla-admin/v1/clients` (signé HMAC).

Par salon :

| Table | Contenu principal |
|---|---|
| `utilisateurs` | nom, rôle, mot de passe haché, langue, actif |
| `espaces`, `postes` | séparation des espaces, fauteuils et cabines |
| `horaires`, `fermetures` | ouverture, congés, jours fériés |
| `categories`, `prestations` | noms FR / EN / AR, durée, prix |
| `competences` | quelle employée fait quelle prestation |
| `clientes` | nom, téléphone, e-mail facultatif, préférences, notes, allergies, consentement aux rappels |
| `rendezvous`, `rendezvous_lignes` | créneau, statut, employée, poste, source |
| `attente` | prestation et période souhaitées |
| `forfaits`, `forfaits_clientes`, `fidelite` | séances restantes, points |
| `recus`, `recu_lignes`, `paiements` | numéro, mode, montant, annulation |
| `commissions` | règle appliquée, montant figé |
| `produits`, `mouvements_stock` | inventaire au format de Jard (en cours de définition) |
| `rappels` | canal, date prévue, état |
| `journal` | actions sensibles |

## 8. Sécurité, données et briques

- Allergies et notes sont des données sensibles : visibles par les seuls profils utiles, absentes des statistiques, des reçus et de la route `/jawla-admin/v1/`. Obligations de la loi 18-07 à vérifier.
- Pas de photo de personne. Démo avec un salon et des clientes fictifs, sans prix présentés comme réels.
- Briques de `rayanem-dev/lib` copiées telles quelles : `basdepage`, `boutoninstaller`, `themedynamique`, sauvegardes multisites, hébergement ; `naim` après publication de `naim-kb.json`.
- Depuis Mahd (passages à demander) : agenda, abonnements, rappels, paiements, QR.
- Aucun chevauchement des boutons flottants ; contrat vitrine complet avant « prête pour la vitrine ».

## 9. Décisions du propriétaire (24/12)

| # | Sujet | Décision |
|---|---|---|
| 1 | Prestations v1 | Coiffure, esthétique, onglerie, maquillage ; hammam et mariée ensuite |
| 2 | Rappels | WhatsApp prérédigé et e-mail ; SMS en option désactivée par défaut |
| 3 | Réservation en ligne | Le salon confirme chaque demande |
| 4 | Commissions | Pourcentage par employée, exception par prestation, montant fixe possible, sur le prix net |
| 5 | Acompte | Facultatif, règle choisie par le salon |
| 6 | Temps de pose | L'employée peut prendre une autre cliente, réglable |
| 7 | Espaces | Libres, définis par le salon |
| 8 | Stock | Consommation et vente aux clientes |
| 9 | Forfaits / fidélité | Forfaits en v1, points ensuite |
| 10 | Adresses | Une seule en v1 |

## 10. Lots

1. Socle : multisite, connexion, rôles, trois langues, briques `lib`.
2. Agenda, clientes, prestations (livré ; horaires et fermetures livrés).
3. Caisse, reçus, commissions (livré).
4. Réservation en ligne, rappels, liste d'attente (livré).
5. Stock, forfaits, statistiques (livré).
6. Contrat vitrine, kit commercial (livrés), Android (dossier prêt, APK à construire après la mise en ligne).

Reste : points de fidélité (après la v1), import / export du stock au format d'inventaire de Jard (format non encore défini).
