# Recette API D8–D9 avec Postman

Importer `D9.postman_collection.json` sur une base de recette dédiée. Les requêtes modifient le tournoi, le parcours et les scores. Préparer un tournoi visible, un parcours de 18 trous et des participants confirmés dont le paiement est réglé selon les règles du tournoi. Un tournoi historique utilise les inscriptions de la table `registrations`. Un tournoi Stroke Play avec programme utilise les inscriptions de compétition et crée une carte par tour planifié.

## Comptes et affectations

Renseigner `baseUrl`, `tournamentId`, `golfCourseId` et un jeton Sanctum du compte testé dans `token`. Garder le jeton dans les variables locales de Postman. Créer un marqueur avec `POST /api/admin/scorekeepers` en envoyant `firstName`, `lastName`, `email` et `password`. Après planification des groupes, l’admin peut lire leurs identifiants via `GET /api/admin/tournaments/{tournamentId}/scoring/groups`. Affecter, remplacer ou retirer le marqueur avec `PUT /api/admin/tournaments/{tournamentId}/scoring/groups/{groupId}` et le corps `{"scorekeeperUserId":123}`. Utiliser `null` pour retirer l’affectation. Vérifier le journal d’audit.

Les profils de la collection sont `admin`, `assigned`, `unassigned` et `anonymous`. Pour `assigned`, utiliser un compte actif `SCOREKEEPER` affecté au tour de la carte testée. La valeur `profile` change les assertions Postman. Le jeton détermine les permissions. Pour `anonymous`, désactiver les cookies et choisir **No Auth**.

## Exécution

1. En admin, configurer les 18 trous, geler les pars et générer les cartes. Une deuxième génération sur les mêmes données renvoie `data.created: 0`.
2. Consulter les cartes avec le compte du marqueur. `GET /api/scorekeeper/assignments` liste ses tournois et groupes. `GET /api/scorekeeper/tournaments/{tournamentId}` fournit les trous et ses cartes. Sélectionner une carte de son groupe et un identifiant de trou de scoring. Les opérations de configuration, de génération, de verrouillage et de publication restent réservées aux administrateurs.
3. Saisir un score, corriger avec sa version courante, puis envoyer la même ancienne version. Le conflit renvoie HTTP 409, le code `SCORE_VERSION_CONFLICT` et la valeur actuelle. Une carte d’un autre groupe affecté à quelqu’un d’autre renvoie HTTP 403, comme l’accès aux pages privées d’un autre rôle.
4. Vérifier le classement public après chaque score. Il renvoie un délai de scrutation de 1 000 ms pendant la saisie. Une fois le scoring verrouillé, toute écriture de score renvoie HTTP 409. Publier les résultats. Le classement renvoie alors `state: "OFFICIAL"` et `pollIntervalMs: null`.
5. Rouvrir la saisie, corriger le score et vérifier l’acteur, la date et les valeurs avant/après dans **Audit**. Retirer l’affectation et vérifier que la lecture des cartes et les modifications renvoient HTTP 403 pour le marqueur.

Rejouer les tests HTTP Laravel sur SQLite avec `php vendor/bin/phpunit tests/Feature/LiveScoringTest.php`. Pour mesurer le délai d’affichage et vérifier l’arrêt du rafraîchissement après publication, suivre le parcours dans [DEMONSTRATION.md](DEMONSTRATION.md).
