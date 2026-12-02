# Installation et recette de démonstration APEX Network

**URL HTTPS** — en attente de l’hôte et du domaine de démonstration. Le dépôt Git et le serveur local ne fournissent pas de cible de déploiement.

## Jeu de données N02

Configurer `backend/.env` à partir de `.env.example` avec `APP_ENV=local` et une base MySQL ou MariaDB dédiée et vide. Depuis `backend/`, exécuter les commandes suivantes. Générer la clé uniquement pour une nouvelle installation.

```sh
composer install
php artisan key:generate
php artisan migrate
php artisan db:seed --class=ApexDemoSeeder
php artisan serve --host=127.0.0.1 --port=8000
```

Depuis `frontend/`, exécuter `npm ci` puis `npm run dev -- --host localhost`. Ouvrir `http://localhost:5173`.

| Compte local | Rôle ou handicap |
|---|---|
| `apex-demo-admin@example.test` | Administrateur |
| `apex-demo-player-amina@example.test` | 4,2 · première série |
| `apex-demo-player-salma@example.test` | 8,5 · première série |
| `apex-demo-player-nine@example.test` | 9,0 · première série |
| `apex-demo-player-nine-one@example.test` | 9,1 · deuxième série |
| `apex-demo-player-spare@example.test` | 12,5 · deuxième série |
| `apex-demo-player-ilias@example.test` | 20,3 · deuxième série |

Le mot de passe commun **en local uniquement** est `ApexDemo-Local-2026!`. Les deux invités sont Nadia et Lina et disposent de fiches sans compte de connexion.

| Tournoi | État initial | Tarif affiché | Places occupées |
|---|---|---:|---:|
| APEX Demo — Open | Inscriptions ouvertes | 250 MAD | 3 / 12 |
| APEX Demo — Full | Complet pendant la période d’inscription | 300 MAD | 2 / 2 |
| APEX Demo — Inscriptions clôturées | Date limite passée | 350 MAD | 1 / 16 |
| APEX Demo — Terminé | Tournoi passé | 400 MAD | 2 / 24 |
| APEX Demo — Brouillon | Visible par l’administration | 200 MAD | 0 / 20 |

Connecter `player-spare`, vérifier les refus sur les tournois complet et clôturé, puis s’inscrire à **Open**, tenter une seconde inscription et annuler depuis « Mes inscriptions ». Côté administrateur, ouvrir les participants de **Full**, comparer les séries des handicaps 9,0 et 9,1 et télécharger le CSV. Utiliser **Brouillon** pour la publication et **Terminé** pour l’archivage. Les dates sont relatives au premier chargement. Une relance complète les données manquantes et conserve l’historique des tournois déjà présents.

## Déploiement privé sous HTTPS

1. Préparer une instance de démonstration et une base distinctes, avec PHP et les extensions déclarées par Composer, un client MySQL/MariaDB compatible et une version de Node compatible avec le Vite verrouillé. Réserver l’accès au client et à l’équipe de recette.
2. Installer le backend depuis `backend/` avec `composer install --no-dev --optimize-autoloader`. Remplir `.env` à partir de [production.env.example](production.env.example) pour une nouvelle instance. Pour une instance existante, conserver `APP_KEY` et appliquer uniquement les paramètres nécessaires. Renseigner `APP_URL` et `FRONTEND_URL` avec la même origine HTTPS, puis `SANCTUM_STATEFUL_DOMAINS` avec son hôte, sans schéma. Renseigner les paramètres de la base via le mécanisme de secrets de l’hébergeur. Utiliser un compte de base dédié. Restreindre la lecture de `.env` et donner au processus PHP les droits d’écriture sur `storage` et `bootstrap/cache`.
3. Sur une base dédiée vide, générer la clé une seule fois avec `php artisan key:generate`, puis appliquer `php artisan migrate --force`. Sur une base déjà utilisée, effectuer et vérifier une sauvegarde avant de migrer. Créer le lien `php artisan storage:link` s’il est absent.
4. Préparer le jeu de données en réseau privé, sur une base de démonstration neuve et dédiée, avec une instance de préparation `APP_ENV=local` et `APP_DEBUG=false`. Injecter dans le processus deux secrets aléatoires distincts d’au moins 16 caractères via `APEX_DEMO_ADMIN_PASSWORD` et `APEX_DEMO_PLAYER_PASSWORD`, puis exécuter `php artisan db:seed --class=ApexDemoSeeder`. Les adresses sont celles du tableau. Distribuer le secret administrateur séparément du secret joueur. Le seeder conserve les mots de passe des comptes déjà présents. Utiliser une base neuve pour cette préparation. Remettre `APP_ENV=production`, retirer les secrets de seed de l’environnement et exécuter `php artisan config:cache` puis `php artisan route:cache` avant l’ouverture réseau.
5. Depuis `frontend/`, exécuter `npm ci` puis `npm run build` avec `VITE_SERVER_URL=/api`. Servir `frontend/dist` avec repli vers `index.html` pour les routes React. Sur la même origine HTTPS, faire traiter `/api` et `/sanctum` par Laravel, avec racine `backend/public`, et servir `/storage` depuis les seuls fichiers publics publiés par Laravel. Faire suivre le schéma HTTPS par le proxy si le TLS est terminé en amont. Restreindre la confiance aux proxys connus. Exclure les sources, fichiers cachés, journaux et sauvegardes des racines web.
6. Contrôler le certificat, le chargement direct d’une route React, le retour `204` de `/sanctum/csrf-cookie` et la présence de `Secure` sur les cookies. Tester connexion puis déconnexion depuis le navigateur, accès API et contrôle des rôles, refus d’une requête sans CSRF, export CSV, messages d’erreur français et absence de traces techniques côté client. Rejouer la recette T01–T12 ci-dessous.

## Sauvegarde et restauration

Depuis `backend/`, côté démonstration, utiliser le script existant et un chemin privé neuf. Utiliser un socket local ou un canal protégé vers MySQL. Le script écrit aussi l’empreinte SHA-256 et refuse d’écraser un fichier existant.

```sh
php scripts/database.php backup /chemin/prive/apex-demo.sql
php scripts/database.php verify /chemin/prive/apex-demo.sql
```

Pour restaurer, créer une **autre base vide** et configurer une instance de restauration isolée pour la pointer, avec un compte limité à cette base. Arrêter les workers, désactiver le trafic et les tâches planifiées, puis exécuter les commandes suivantes. Remplacer `nom_base_vide` par le nom configuré. Laisser l’instance en maintenance si une commande échoue.

```sh
php artisan config:clear
php artisan down
php scripts/database.php verify /chemin/prive/apex-demo.sql
php scripts/database.php restore /chemin/prive/apex-demo.sql --confirm-empty=nom_base_vide
php artisan migrate:status
```

Comparer les nombres de lignes dans `users`, `tournaments`, `guests`, `registrations` et `audit_events` avec ceux relevés à la sauvegarde. Vérifier les liens entre inscriptions, tournois et participants ainsi que les capacités. En réseau privé, valider la connexion, le tournoi complet et l’export CSV. Consigner l’heure, la version, l’empreinte, les deux bases, les valeurs comparées et le résultat de la recette avant toute bascule. Exécuter `php artisan up` uniquement quand les contrôles sont terminés. Aucune sauvegarde ni restauration distante n’a été exécutée pour N03.

## Recette T01–T12 sur la cible HTTPS

Scénarios repris du tableau existant dans [ACCEPTANCE.md](ACCEPTANCE.md). Le cahier v1.0 original n’est pas disponible dans le dépôt inspecté. Les résultats historiques et les tests locaux ne valent pas recette de la nouvelle cible.

| ID | Scénario à exécuter | Attendu | Obtenu sur la cible | Statut |
|---|---|---|---|---|
| T01 | Créer un joueur, essayer un doublon, se connecter | Création valide, unicité et connexion | Cible indisponible | BLOCKED |
| T02 | Consulter et filtrer les tournois, publier un brouillon | Brouillon caché puis tournoi visible après publication | Cible indisponible | BLOCKED |
| T03 | Inscrire un joueur éligible | Inscription confirmée sans paiement | Cible indisponible | BLOCKED |
| T04 | Répéter la même inscription active | Doublon refusé | Cible indisponible | BLOCKED |
| T05 | Demander une place dans un tournoi complet | Inscription refusée, capacité respectée | Cible indisponible | BLOCKED |
| T06 | Envoyer deux demandes concurrentes pour la dernière place | Une seule confirmation | Cible indisponible | BLOCKED |
| T07 | Essayer à la clôture et après | Inscription refusée | Cible indisponible | BLOCKED |
| T08 | Annuler puis se réinscrire pendant l’ouverture | Place libérée et historique conservé | Cible indisponible | BLOCKED |
| T09 | Comparer les handicaps 9,0 et 9,1 | Première et deuxième séries respectivement | Cible indisponible | BLOCKED |
| T10 | Ajouter un joueur ou invité, filtrer et exporter | Participants exacts et export accessible à l’administration | Cible indisponible | BLOCKED |
| T11 | Essayer les opérations administrateur avec un joueur et consulter les données d’autrui | Accès non autorisés refusés | Cible indisponible | BLOCKED |
| T12 | Rejouer le parcours sur un écran mobile | Parcours utilisable à largeur étroite | Cible indisponible | BLOCKED |

Pour la recette de la version v1.1, vérifier aussi l’archivage en lecture seule, la conservation des inscriptions, les règles de suppression et la suspension puis la réactivation d’un joueur.
