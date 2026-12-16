# Déploiement HTTPS APEX Network

Le projet est en attente d’une cible d’hébergement autorisée, d’un domaine et des accès de déploiement. Le modèle Nginx/PHP-FPM propose une origine unique pour React et Laravel. Adapter ce routage au service d’hébergement choisi si celui-ci termine TLS sur son propre proxy.

Utiliser PHP 8.2 ou supérieur avec PDO MySQL, les extensions exigées par Composer et Node 24 pour le build. Vérifier la plateforme PHP avec `composer check-platform-reqs --no-dev` sur la cible.

1. Installer les dépendances verrouillées dans une nouvelle release avec `composer install --no-dev --optimize-autoloader` dans `backend/` et `npm ci` dans `frontend/`. Construire le frontend avec `VITE_SERVER_URL=/api npm run build` sur Linux. Servir `frontend/dist` en statique. L’ancien `frontend/dockerfile` utilise Node 18 et un script `start` absent. Cette procédure utilise le build statique.
2. Injecter les valeurs de `backend/production.env.example` dans le coffre ou l’environnement du service. Configurer `APP_URL` et `FRONTEND_URL` avec la même origine HTTPS approuvée, sans slash final. Renseigner `SANCTUM_STATEFUL_DOMAINS` avec son hôte seul, avec le port si non standard. Garder le cookie de session lié à l’hôte. Conserver l’`APP_KEY` existante pour une base déjà utilisée. Réserver les variables `VITE_*` à la configuration publique.
3. Pour une base distante, limiter le réseau aux hôtes applicatifs et aux opérateurs, utiliser le nom DNS du certificat de la base dans `DB_HOST`, renseigner `MYSQL_ATTR_SSL_CA` et exiger TLS côté serveur pour les comptes concernés. Utiliser des comptes à privilèges limités pour l’application, les migrations et les sauvegardes. Pour une base co-localisée, utiliser un socket Unix privé avec `DB_SOCKET`. Contrôler la connexion Laravel distante avec `SHOW SESSION STATUS LIKE 'Ssl_cipher'` depuis le processus applicatif et consigner uniquement si le chiffrement est actif.
4. Renseigner les marqueurs du modèle Nginx à partir des paramètres approuvés. Installer la chaîne complète du certificat délivré pour le domaine, protéger la clé privée et configurer le renouvellement avec rechargement du serveur. Valider la configuration avec `nginx -t`. Le paquet Nginx doit fournir `fastcgi_params` avec `HTTPS $https if_not_empty`. Pour un proxy TLS en amont, adapter la configuration aux seules adresses de proxies autorisées. Monter le stockage public persistant sur le chemin indiqué. Restreindre le processus PHP-FPM au socket privé et aux chemins applicatifs nécessaires.
5. Sauvegarder la base avant migration et valider une restauration isolée. Vérifier les migrations en attente et utiliser `php artisan migrate --force` avec le compte de migration approuvé. Exécuter `php artisan config:cache` et `php artisan route:cache` avec l’environnement définitif. Redémarrer les workers de file et vérifier qu’ils utilisent cette release. Conserver la release précédente et coordonner toute reprise de base séparément.
6. Depuis un client externe, vérifier la redirection HTTP, la chaîne et le nom de certificat avec la validation TLS normale, puis `/up`, une navigation SPA directe, les médias et `/sanctum/csrf-cookie`. Vérifier les attributs de cookies, la connexion, la déconnexion, la protection CSRF et l’absence d’autorisation CORS pour une origine non approuvée. Exécuter la recette C5 dans [ACCEPTANCE.md](../backend/ACCEPTANCE.md) avec des comptes et événements dédiés.

[Configuration HTTPS Nginx](https://nginx.org/en/docs/http/configuring_https_servers.html) · [TLS client MySQL](https://dev.mysql.com/doc/refman/26.10/en/using-encrypted-connections.html) · [TLS client MariaDB](https://mariadb.com/docs/server/security/encryption/data-in-transit-encryption/securing-connections-for-client-and-server)

## Sauvegarde et restauration

Depuis `backend/`, avec le profil approuvé de la base source et un dossier de sauvegarde privé déjà créé sur un stockage chiffré, exécuter les commandes ci-dessous. Utiliser un nom horodaté en UTC et empêcher les changements de schéma pendant le dump.

```sh
backup="/chemin/prive/apex-$(date -u +%Y%m%dT%H%M%SZ).sql"
date -u
php scripts/database.php backup "$backup"
php scripts/database.php verify "$backup"
date -u
```

Conserver le dump et son empreinte ensemble hors du dépôt. Garder une copie protégée séparée du serveur. Sauvegarder aussi le stockage des fichiers et conserver la clé d’application dans le coffre. Le compte de sauvegarde doit pouvoir exporter les tables, vues, déclencheurs, routines et événements présents. Configurer `MYSQL_CLIENT_FLAVOR=mariadb` avec les binaires MariaDB (`MYSQLDUMP_BIN` et `MYSQL_BIN`), ou `mysql` avec les binaires MySQL.

Préparer une instance de vérification sans trafic et sans workers, reliée à une base vide dédiée avec un compte limité à cette base. Désactiver l’exécution des événements planifiés sur cette instance de base. Utiliser un environnement et un cache de configuration qui lui sont propres. Bloquer les sorties mail et autres intégrations, et vérifier la cible avant l’import.

```sh
date -u
php artisan down
php scripts/database.php verify "$backup"
php scripts/database.php restore "$backup" --confirm-empty="$RESTORE_DATABASE"
php artisan migrate:status
date -u
```

Renseigner `RESTORE_DATABASE` avec le nom réel de la base dédiée. En cas d’échec, conserver la cible isolée pour diagnostic et utiliser une nouvelle base vide pour recommencer. Après import, comparer les tables, les migrations, les comptages et les empreintes de données choisies à une référence cohérente avec l’instantané. Contrôler les fichiers et un parcours applicatif avant validation. Consigner les heures UTC, l’emplacement protégé, l’empreinte SHA-256, la cible, les contrôles et leurs résultats sans données personnelles ni identifiants de connexion.
