# Recette APEX NETWORK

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
