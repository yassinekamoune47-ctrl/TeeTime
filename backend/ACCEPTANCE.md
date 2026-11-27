# Recette APEX NETWORK

## Gestion des compétitions et scoring

- La migration existante `2026_12_11_150000_add_apex_round_scorecards` a été répétée sur une copie restaurée puis appliquée à la base MariaDB locale. Les lignes des comptes, tournois, inscriptions, cartes, scores et journaux d’audit ont été comparées avant et après.
- Sur la copie MariaDB, le navigateur a vérifié la génération automatique de deux cartes, l’affectation de deux marqueurs, deux saisies, une correction, le verrouillage, la publication et la réouverture. Les changements sont apparus dans le classement Edge 1 856 ms, 831 ms et 841 ms après les réponses d’écriture à Chrome.
- Le déplacement d’un participant a conservé son score, retiré le groupe vidé et révoqué l’accès de l’ancien marqueur à sa carte. Le nouveau marqueur a ouvert la carte de 18 trous. Les contrôles de navigation au clavier et de débordement ont couvert les écrans admin, marqueur, classement public et l’éditeur des groupes à 375, 768, 1 024 et 1 440 px.

## Recette locale du 14 décembre 2026

- MariaDB 10.4.32 isolée. Sauvegarde et restauration des migrations et des données du seeder de démonstration, de 10:38:32 à 10:38:48 UTC (11:38:32 à 11:38:48 à Casablanca). Cible vide `apex_rehearsal_dst`, source `apex_rehearsal_src`. Commandes `php scripts/database.php backup <fichier>`, `verify <fichier>`, `php artisan down`, `restore <fichier> --confirm-empty=apex_rehearsal_dst`, puis `php artisan up` dans le dossier de maintenance isolé.
- Empreinte de la sauvegarde `210314e0a8054a5a5a44598bc14da2b1e8f05a47c5b8066587f79f243f7c32d8`. Comptages identiques source et cible pour les migrations (65), comptes (7), tournois (5) et inscriptions (7).
- T06 rejoué avec `php scripts/test-concurrency.php --run` sur la restauration isolée. Deux connexions HTTP en attente du même verrou, une réponse HTTP 201 et une HTTP 422, une inscription confirmée pour une place.
- Suite backend finale `php vendor/bin/phpunit` réussie, 268 tests et 4 400 assertions. Le test du marqueur reçoit HTTP 200 pour le groupe affecté et HTTP 403 pour un autre groupe ou après révocation. Le test de réservation attend HTTP 201 et passe en utilisant le créneau libre choisi par le scénario, sans remplacer cette sélection par un autre créneau.
- Frontend : 20 tests réussis, lint et build Vite réussis. Vite signale un fichier JavaScript supérieur à 500 kB après minification.
- Recette locale sur Chrome et Edge, quatre processus PHP et MariaDB 10.4.32. Configuration, génération des cartes, création et affectation de deux marqueurs depuis l’interface admin. À 375, 768, 1024 et 1440 px, les écrans marqueur, classement public et admin sont parcourus au clavier sans débordement horizontal, avec un nom long dans le classement. Les affichages de deux saisies et d’une correction sont observés 1 373 ms, 825 ms et 1 356 ms après les réponses d’écriture. Vérification du verrouillage, des résultats officiels, de l’arrêt des requêtes automatiques et de la réouverture. L’essai initial sur le serveur PHP local à processus unique avait dépassé le seuil.
- Vérification du thème sombre du marqueur à 375 px. Parcours joueur contrôlé en navigateur : module désactivé, tournoi clos, inscription payante, exonération administrative avec motif requis, annulation et historique conservé. Deux courriels remis au serveur SMTP de recette pendant l’inscription et la confirmation.
- Récupération du mot de passe vérifiée en navigateur à 375 px avec un serveur SMTP de recette. Saisie invalide signalée en français, code reçu, mauvais code refusé, session précédente révoquée et connexion réussie avec le nouveau mot de passe. La délivrabilité externe reste à contrôler sur l’hébergement cible.
- C7 : le seeder APEX ne crée aucun ancien gestionnaire. `apex:legacy-managers` retrouve un compte `ROLE_MANAGER` suspendu ajouté sur une base de recette. Reporter l’inventaire réel et la décision nominative sur la cible.
- C5 reste en attente de la cible HTTPS et de la recette T01–T12 sur la release déployée. Les mesures locales ci-dessus concernent des données synthétiques.

Référence : brief APEX NETWORK fourni, critères T01–T12. Date de vérification : 19 novembre 2026. Le PDF officiel n'était pas joint à la session.

## État de départ vérifié

- MariaDB 10.4.32, connexion Laravel `mysql`, base existante `teetime`.
- 7 utilisateurs, 2 tournois ; tables `registrations`, `guests`, `audit_events` absentes avant extension.
- Seule modification antérieure : migration historique des statuts rendue indépendante des constantes du modèle.
- `php artisan test` avant extension : **97 tests réussis, 1877 assertions**, 90,98 s.
- Sauvegarde complète préalable réalisée hors dépôt et empreinte SHA-256 vérifiée.
- Empreintes des lignes d’origine enregistrées sur 12 tables métier, sans conserver de données personnelles en clair dans le fichier de contrôle.

## Vérifications après extension

Suite complète exécutée le 19 novembre 2026 : **146 tests réussis, 2472 assertions**. Build et lint frontend réussis.

| Critère | Vérification attendue | Résultat |
|---|---|---|
| T01 — Compte | Création valide, unicité, connexion | Réussi par tests d’authentification, validation email et handicap |
| T02 — Publication | Brouillon caché, publié visible | Réussi par tests de visibilité et cycle de vie |
| T03 — Inscription | Joueur éligible confirmé sans paiement | Réussi, réponse 201 et statut `CONFIRMED` |
| T04 — Doublon | Deuxième inscription active refusée | Réussi au service et par contrainte unique |
| T05 — Complet | Capacité jamais dépassée | Réussi par tests automatisés et T06 MariaDB |
| T06 — Concurrence | Deux requêtes en contention réelle, une confirmation | Réussi le 19/11/2026 sur MariaDB 10.4.32 : 2 workers HTTP bloqués, réponses 201/422, 1 inscription confirmée pour 1 place |
| T07 — Fermeture | Refus après clôture, y compris limite exacte | Réussi par tests de fenêtre et frontière de clôture |
| T08 — Annulation | Place libérée, historique et date conservés | Réussi, réinscription possible et historique conservé |
| T09 — Catégorie | 9,0 première série, 9,1 deuxième série | Réussi, y compris modification du handicap tournoi |
| T10 — Administration | Ajout joueur/invité, liste et export | Réussi, filtres et protection CSV inclus |
| T11 — Sécurité | Rôles, propriété, données privées, contrôle serveur | Réussi par tests d’accès, propriété et statuts de compte |
| T12 — Mobile | Parcours dans un viewport étroit réel | Non vérifié visuellement : hôte du navigateur intégré indisponible ; structure responsive compilée |

## Limites et exploitation

- La restauration n’a pas été exécutée sur la base active : préserver les données interdit un essai destructif. L’intégrité de la sauvegarde a été vérifiée ; cela ne constitue pas une preuve de restauration complète.
- L’hébergement public, son domaine et ses accès ne sont pas fournis. Une application locale n’est pas une démo publiquement déployée.
- Les règles gratuité, capacité facultative et annulation pendant l’ouverture sont les hypothèses proposées par le cahier des charges, à confirmer avant lancement public.
- Le serveur local audité a `APP_DEBUG=true`. Pour publication : `APP_ENV=production`, `APP_DEBUG=false`, HTTPS et contrôle des comptes de test obligatoires.

## C5 — Recette de déploiement du 6 décembre 2026

**Déploiement bloqué.** La configuration disponible documente un environnement local. Aucun hébergement autorisé, domaine, accès de publication, profil de base de déploiement ou compte de recette distant n’a été fourni. URL HTTPS, certificat et restauration distante restent à vérifier. Voir le [guide de déploiement C5](../deployment/README.md).

### Répétition locale de sauvegarde et de restauration

MariaDB 10.4.32 locale, schémas isolés `apex_c5_src_d5a5766b` et `apex_c5_dst_d5a5766b`, une table InnoDB et deux lignes synthétiques. Le mode maintenance utilisait son propre dossier Laravel. Aucune écriture dans la base applicative.

| Étape | Heure UTC | Preuve |
|---|---|---|
| Début | 18:20:07 | Création de deux schémas dédiés |
| Sauvegarde | 18:20:14 | `php scripts/database.php backup "$backup"` a créé le dump et son fichier SHA-256 |
| Intégrité | Entre 18:20:14 et 18:20:18 | `php scripts/database.php verify "$backup"` a validé l’empreinte |
| Restauration | 18:20:18 | `php scripts/database.php restore "$backup" --confirm-empty=apex_c5_dst_d5a5766b` a importé le dump |
| Vérification | 18:20:19 | Deux lignes source et cible avec la même empreinte ordonnée `bb3bc2d5e2b8c839413cf2b227cb0e288566c026ee34d29f3f16c549f79f056e`. Un deuxième import a été refusé car la cible contenait déjà une table. |

- Emplacement local du dump et de son fichier compagnon `rehearsal.sql.sha256` sous `%LOCALAPPDATA%\Temp\apex-c5-20261206T182007Z-d5a5766b\rehearsal.sql`.
- SHA-256 du dump `e9e6e7facc3e3892cd34cfa4016457e5b5bf462bf29ce236fa4559e2f54280fa`.
- Sauvegarde et restauration du déploiement **bloquées**. Consigner les résultats de l’instance autorisée après mise à disposition.
- Contrôles locaux C5 réussis : build React avec `VITE_SERVER_URL=/api`, origines CORS limitées à la valeur configurée en production, refus de lancer une sauvegarde TCP de production sans CA.
- **C5-LOCAL-01 — Réservation.** `php artisan test --compact` : 212 réussis, 1 échec, 3 557 assertions. `ApiIntegrationTest::test_reservation_saves_selected_reservation_date` a reçu HTTP 422 au lieu de 201 sur `POST /api/reservations/add` (`tests/Feature/ApiIntegrationTest.php:599`). Reproduction ciblée : `php artisan test --filter=test_reservation_saves_selected_reservation_date`. Le scénario sélectionne d’abord un créneau sans réservation puis écrase cette sélection avec le premier créneau ouvert. Vérifier les données du scénario et le motif du 422 avant publication.

### Tickets de recette HTTPS

Tickets consignés dans ce fichier. Preuve commune du blocage pour chaque ligne : aucune origine HTTPS autorisée ni accès associé n’a été fourni. Chaque critère est à exécuter sur la release déployée. Les résultats historiques ci-dessus concernent les vérifications antérieures.

| Ticket | Test | Statut | Preuve à joindre après exécution |
|---|---|---|---|
| C5-T01 | Compte | BLOQUÉ | Inscription valide, email en double refusé, connexion et session authentifiée |
| C5-T02 | Publication | BLOQUÉ | Visibilité publique avant et après publication |
| C5-T03 | Inscription | BLOQUÉ | Réponse 201 et `CONFIRMED` sans paiement |
| C5-T04 | Doublon | BLOQUÉ | Deuxième requête refusée et une seule inscription active |
| C5-T05 | Complet | BLOQUÉ | Demande excédentaire refusée et capacité respectée |
| C5-T06 | Concurrence | BLOQUÉ | Deux requêtes HTTPS en contention sur la dernière place, statuts 201/422 et une seule confirmation |
| C5-T07 | Fermeture | BLOQUÉ | Refus à l’heure exacte de fermeture et après |
| C5-T08 | Annulation | BLOQUÉ | Place libérée, date et historique conservés |
| C5-T09 | Catégorie | BLOQUÉ | Classements de 9,0 et 9,1 et contrôle du handicap tournoi |
| C5-T10 | Administration | BLOQUÉ | Ajout joueur/invité, liste, filtres et export CSV |
| C5-T11 | Sécurité | BLOQUÉ | Accès autorisés et refusés selon rôle et propriétaire, données privées masquées, contrôles côté serveur |
| C5-T12 | Mobile | BLOQUÉ | Captures et parcours en navigateur à 375 px, contrôles à 768, 1024 et 1440 px, clavier et débordements |

Pour chaque exécution, consigner l’URL approuvée, la release, l’heure UTC et les preuves expurgées. Marquer `PASS` si le résultat attendu est observé. Pour un échec, ajouter au ticket le résultat observé, les étapes de reproduction et la preuve expurgée.

## Fichiers modifiés pour la reprise du cahier des charges

| Répertoire | Fichiers |
|---|---|
| `backend/app/Http/Controllers/Api` | `AuditController.php`, `CompetitionController.php`, `ScorecardController.php`, `ScorekeeperController.php`, `UserController.php` |
| `backend/app/Http/Middleware`, `backend/app/Models`, `backend/app/Policies` | `RestrictScorekeeper.php`, `Tournament.php`, `User.php`, `ScoringPolicy.php` |
| `backend/app/Services` | `LeaderboardService.php`, `ScorecardService.php`, `ScoreEntryService.php`, `ScoringConfigurationService.php` |
| `backend/bootstrap`, `backend/routes`, `backend/tests/Feature` | `app.php`, `api.php`, `console.php`, `ApiIntegrationTest.php`, `LiveScoringTest.php` |
| `backend` | `ACCEPTANCE.md`, `DEMONSTRATION.md`, `README.md`, `D9-POSTMAN.md`, `D9.postman_collection.json` |
| `frontend/src/features/tournaments` | `competition.api.ts`, `hooks.ts`, `components/ScoreEditor.tsx`, `components/ScoringAdmin.tsx`, `components/TournamentLeaderboard.tsx`, `components/TournamentRegistration.tsx`, `pages/CompetitionAdminPage.tsx`, `pages/MyRegistrationsPage.tsx`, `pages/ScorekeeperPage.tsx`, `pages/TournamentParticipantsPage.tsx` |
| `frontend/src/features/admin/pages`, `frontend/src/features/manager/pages` | `AuditPage.tsx`, `audit-event-view.ts`, `UsersPage.tsx`, `ManageTournamentsPage.tsx` |
| `frontend/src/api/endpoints`, `frontend/src/types`, `frontend/src/routes` | `audit.api.ts`, `tournament.api.ts`, `user.types.ts`, `lazy.ts`, `navigation.ts`, `page-access.ts`, `router.ts` |
| `frontend/src/i18n/locales`, `frontend/tests` | `fr/app.json`, `fr/tournaments.json`, `en/app.json`, `en/tournaments.json`, `navigation.test.mjs` |
