# APEX NETWORK — MVP inscriptions aux tournois

Extension du projet TeeTime existant : Laravel 12, PHP 8.2+, Sanctum, MariaDB/MySQL, React 19, TypeScript et Vite. Les modules réservations de départs, boutique, adhésions, campus et leurs paiements restent indépendants et ne font pas partie du MVP APEX.

## Périmètre et décisions

Référence : Cahier des charges fonctionnel MVP, version 1.0, 7 pages. La livraison couvre les inscriptions, pas la totalité du SRS Phase 1.

Hypothèses métier du document, à confirmer avant lancement public : inscription gratuite même si un tarif indicatif est affiché ; annulation joueur seulement pendant l’ouverture effective ; capacité facultative ; invités et CSV inclus. Le rôle `ADMIN` administre les tournois et les joueurs. L’administrateur peut annuler après clôture. Ajouter un participant ne contourne pas la période, la capacité ni l’unicité.

Les inscriptions payantes utilisent des statuts de suivi et une exonération auditée. Le règlement est géré hors ligne. Le scoring Stroke Play couvre les cartes, la saisie par groupe et le classement public. Une archive conserve son historique et ne reçoit plus d’inscriptions. La passerelle de paiement, les notifications push et les applications natives restent hors périmètre.

### Scoring et marqueurs

Dans **Tournois → Tournois avec programme et scoring**, ouvrir un tournoi Stroke Play. Configurer les 18 pars et planifier les groupes avec les inscrits confirmés dont les frais sont réglés ou exonérés, ou qui jouent gratuitement. Les cartes sont générées automatiquement dès que les groupes et le parcours sont configurés, puis lors de l’ouverture de la saisie si nécessaire. **Générer les cartes** permet aussi de relancer l’opération sans doublon. Dans **Scoring en direct**, créer les comptes marqueurs et enregistrer leurs affectations. Plusieurs groupes peuvent partager le même marqueur. Utiliser le filtre **Marqueur** dans **Utilisateurs** pour identifier les comptes et gérer leur statut.

Pour déplacer un participant, ouvrir **Groupes et départs → Modifier les participants** dans le groupe de destination et enregistrer la liste. Le transfert est atomique sur le même tour. Un groupe vidé est retiré et son affectation est journalisée. Le participant garde sa carte et ses scores pour ce tour. Un programme devenu obsolète doit être rechargé avant enregistrement.

Pour utiliser un compte joueur existant, ouvrir **Gestion des utilisateurs → Comptes**, sélectionner le joueur actif avec **Voir la fiche**, puis choisir **Nommer marqueur → Confirmer le rôle marqueur**. Le compte conserve son identité, son mot de passe et son historique. Il doit se reconnecter après le changement de rôle. Affecter ensuite le compte depuis **Scoring en direct → Affectation des marqueurs**, puis enregistrer chaque groupe.

La fiche de compte expose l’historique des inscriptions aux tournois et aux compétitions. L’onglet **Invités** conserve la création, la modification, l’archivage et le rattachement des invités. Les anciens liens `/apex-players` et `/apex-players?tab=guests` ouvrent le filtre **Joueurs** ou l’onglet **Invités** de la section unifiée.

Le compte marqueur ouvre directement **Saisie des scores**. Il choisit son tournoi, puis son groupe, le participant et le trou. Les boutons **+** et **−** modifient la valeur locale avant enregistrement. La carte dépliable affiche tous les trous, les coups saisis et la progression. Une correction concurrente demande de reprendre la dernière valeur. Les affectations, saisies et corrections sont visibles dans **Audit**.

L’administrateur ouvre la saisie, la verrouille, publie les résultats ou la rouvre. La fiche publique interroge le classement à une seconde d’intervalle en mode provisoire. La publication conserve un instantané et arrête le rafraîchissement. Les classements d’un tournoi à plusieurs tours se consultent tour par tour. Voir [la recette D9 avec Postman](D9-POSTMAN.md).

Le classement est aussi visible sur le programme administrateur, y compris pour les compétitions privées. Le scoring automatique couvre le Stroke Play brut sur 18 trous. La saisie de résultats par le comité reste disponible pour le Stableford, le Match Play et le Scramble.

Le scoring des compétitions nécessite la migration existante `2026_12_11_150000_add_apex_round_scorecards`. Elle rattache les cartes à une inscription de compétition et à un tour, impose l’unicité et l’appartenance au même tournoi, et conserve les cartes historiques rattachées aux inscriptions classiques. Les 18 trous du tournoi sont partagés par les cartes et les scores sont enregistrés à la première saisie.

### Anciens comptes gestionnaires

`php artisan apex:legacy-managers` liste les identifiants, statuts et clubs associés des comptes `MANAGER` et `ROLE_MANAGER` sur la base courante. Le filtre **Ancien gestionnaire** de la page **Utilisateurs** permet leur revue. Le rôle historique conserve l’accès à son profil et aux données associées. Toute attribution de droits administrateur relève d’une décision nominative du responsable APEX. Effectuer l’inventaire sur la base cible avant la mise en ligne.

Les tournois peuvent utiliser un parcours lié et les anciens tournois peuvent conserver un libellé de parcours. Les anciens tournois sans parcours ou période restent conservés et signalés comme incomplets ; l’administrateur complète leurs champs avant de recevoir des inscriptions. Aucune date, capacité ni inscription n’est inventée pour eux. Le compteur historique `current_participants` n’est pas une source de vérité : seuls les enregistrements `CONFIRMED` comptent.

## Installation sur le projet existant

Ne pas utiliser `migrate:fresh`, `migrate:refresh`, `db:wipe`, ni supprimer une base. Ne pas lancer le seeder général TeeTime sur une base existante : il intervient dans d’autres modules.

Depuis `backend/` :

```sh
composer install
php artisan migrate:status
php scripts/database.php backup /chemin/prive/apex-avant-migration.sql
php scripts/database.php verify /chemin/prive/apex-avant-migration.sql
php artisan migrate
php artisan serve --host=127.0.0.1 --port=8000
```

Pour une installation de démonstration neuve, suivre [Installation et recette de démonstration](DEMONSTRATION.md). Depuis `backend/`, `php artisan db:seed --class=ApexDemoSeeder` sur la base dédiée et migrée crée un administrateur et six joueurs, ainsi que deux fiches invitées. Ce seeder est réservé à `local` et `testing` et conserve les dates, comptes, handicaps et inscriptions des précédentes exécutions.

Le Vite verrouillé exige Node.js 20.19 ou supérieur sur la branche 20.x, ou Node.js 22.12 ou supérieur. Depuis `frontend/`, dans un second terminal :

```sh
npm ci
npm run dev -- --host localhost
```

Définir `VITE_SERVER_URL=/api` dans `frontend/.env` et démarrer ou redémarrer Vite. `VITE_DEV_SERVER_URL` sert de repli si la variable principale est absente. Ouvrir `http://localhost:5173`. Vite relaie `/api`, `/sanctum` et `/storage` vers `http://127.0.0.1:8000` par défaut. Si ce port est occupé par une autre instance, démarrer TeeTime sur un port dédié (par exemple `php artisan serve --host=127.0.0.1 --port=8010 --tries=1`) et définir `DEV_API_TARGET=http://127.0.0.1:8010` dans `frontend/.env.development` avant de redémarrer Vite. Garder le même hôte pendant la connexion et la navigation. Le navigateur utilise la session et le jeton CSRF Sanctum via le proxy.

Sur une installation neuve uniquement, préparer les fichiers d’environnement à partir des exemples fournis et générer `APP_KEY` une seule fois. Ne jamais régénérer la clé d’une installation existante. Créer le lien `php artisan storage:link` uniquement s’il n’existe pas.

### Variables d’environnement

Ne pas versionner ni afficher les fichiers contenant les secrets.

| Variable | Usage |
|---|---|
| `APP_ENV`, `APP_DEBUG`, `APP_URL`, `APP_KEY` | Environnement, erreurs, URL et clé existante |
| `DB_CONNECTION=mysql`, `DB_HOST`, `DB_PORT`, `DB_DATABASE`, `DB_USERNAME`, `DB_PASSWORD` | Base MariaDB existante |
| `SESSION_DRIVER`, `SESSION_DOMAIN`, `SESSION_SECURE_COOKIE` | Sessions et cookies, HTTPS en public |
| `SANCTUM_STATEFUL_DOMAINS` | Hôtes frontend autorisés avec leurs ports |
| `FRONTEND_URL` | Origine frontend acceptée par CORS |
| `VITE_SERVER_URL` | URL API frontend. Utiliser `/api` avec le proxy Vite ou le relais de production. |
| `MYSQLDUMP_BIN`, `MYSQL_BIN` | Chemins facultatifs des exécutables de sauvegarde/restauration |

Les dates sont stockées dans le fuseau de l’application (UTC dans l’installation auditée) ; l’API fournit des dates ISO avec fuseau et les formulaires convertissent les heures locales. La période autorisée est `[ouverture, clôture[` ; `ouverture < clôture <= date du tournoi`.

### E-mails du Cercle

En production, définir `APP_URL` sur l’URL publique HTTPS de Laravel, accessible depuis les liens de désabonnement. Configurer `MAIL_MAILER=smtp`, les paramètres SMTP du fournisseur et une adresse `MAIL_FROM_ADDRESS` autorisée. Le transport local `log` sert à vérifier le contenu sans livrer de messages.

Conserver `QUEUE_CONNECTION=database` ou configurer une autre file persistante. Après les migrations, faire tourner `php artisan queue:work` sous le gestionnaire de services du déploiement. Après un changement de configuration, actualiser le cache Laravel et redémarrer les workers avec `php artisan queue:restart`.

### Récupération du mot de passe

Appliquer les migrations puis faire tourner le worker de file décrit ci-dessus. Configurer `PASSWORD_RECOVERY_MAILER=smtp`, les paramètres SMTP et l’adresse d’expédition du fournisseur. La récupération utilise un transport direct de livraison et rejette les transports de journalisation et ceux avec bascule.

### Expiration des sessions

`SESSION_IDLE_MINUTES` fixe le délai par défaut (30 minutes). La valeur enregistrée dans **Administration → Paramètres** est prioritaire et s’applique aux sessions existantes. Les requêtes de consultation envoyées en arrière-plan ne prolongent pas une session navigateur. Pour les jetons Sanctum, chaque requête authentifiée compte comme activité et `SANCTUM_TOKEN_LIFETIME_MINUTES` fixe leur durée absolue (1 440 minutes par défaut). Sur plusieurs instances, utiliser un cache Laravel partagé pour conserver l’activité des sessions.

### E-mails d’inscription

Configurer `MAIL_MAILER=smtp` et le worker Laravel, puis lancer `php artisan schedule:run` chaque minute. La tâche `registration-email-recovery` remet en file les envois enregistrés qui n’ont pas été pris en charge. Les échecs de transport sont journalisés avec l’identifiant d’envoi. Après une tentative auprès du transport, une relance automatique pourrait doubler un message déjà accepté. Le système conserve donc la tentative pour diagnostic.

### Suivi des frais de tournoi

Les nouvelles inscriptions gratuites sont confirmées si une place est disponible. Pour un tarif supérieur à zéro, l’inscription attend qu’un administrateur enregistre le règlement hors plateforme ou justifie une exonération. Un échec peut être remis en attente ou régularisé. Les inscriptions antérieures conservent leur statut et affichent un paiement « Non renseigné ». Les modifications et justifications sont conservées dans le journal d’audit.

## Opérations API

Préfixe `/api`. Réponses JSON `{success, message, data}` ; validation ou règle métier refusée `422`, session absente `401`, rôle interdit `403`. Les chemins historiques sont conservés. Les écritures par cookie exigent le CSRF ; récupérer `/sanctum/csrf-cookie` avant connexion. Les listes de participants joueurs ne diffusent ni email, ni téléphone, ni licence.

| Méthode / chemin | Accès et objet |
|---|---|
| `POST /auth/sign-up`, `POST /login`, `POST /auth/logout`, `GET /auth/me` | Authentification existante |
| `POST /auth/password/request`, `POST /auth/password/verify`, `POST /auth/password/reset` | Récupération par code e-mail puis par jeton à usage unique |
| `PATCH /users/updateMyData` | Profil personnel, handicap sans modifier les instantanés événementiels |
| `POST /tournaments/public-search` | Visiteur : recherche `q`, `location`, `date`, `status`, `view` (`upcoming`, `open`, `finished`), `page`, `size` |
| `GET /tournaments/{id}` | Fiche publiée ; brouillon réservé à APEX |
| `POST /tournaments/search` | APEX : recherche incluant les brouillons |
| `POST /tournaments`, `PUT /tournaments` | APEX : créer / modifier (`id` dans le corps de modification) |
| `DELETE /tournaments/{id}` | APEX : refus si une inscription existe, même annulée |
| `POST /tournaments/{id}/registrations` | Joueur : inscription avec contrôles serveur et handicap du profil |
| `GET /tournaments/{id}/participants` | Joueur/APEX : liste limitée, tournoi publié |
| `GET /me/registrations` | Joueur : ses inscriptions et historique |
| `POST /registrations/{id}/cancel` | Propriétaire pendant ouverture ou APEX ; historique conservé |
| `GET /admin/tournaments/{id}/registrations` | APEX : filtres `q`, `category`, `status` |
| `POST /admin/tournaments/{id}/participants` | APEX : exactement un `userId`, `guestId` ou objet `guest` |
| `PATCH /admin/registrations/{id}` | APEX : `handicapEvent`, seulement avant clôture |
| `GET /admin/tournaments/{id}/participants.csv` | APEX : mêmes filtres, UTF-8 BOM, séparateur `;`, cellules protégées contre les formules |
| `GET /admin/players`, `PATCH /admin/players/{id}` | APEX : recherche `q`, modification de `currentHandicap` |
| `GET /admin/guests`, `POST /admin/guests` | APEX : recherche/création d’invités |
| `GET /dashboard/apex` | APEX : statistiques calculées et inscriptions récentes |

Champs tournoi : `name`, `description`, `courseName`, `date`, `location`, `registrationOpensAt`, `registrationClosesAt`, `entryFee` (indicatif), `maxParticipants` (null = illimité), image existante. Nouveau tournoi toujours en brouillon. Champs invité : `firstName`, `lastName`, `gender`, `currentHandicap`, email/téléphone facultatifs.

Catégories : `FIRST_SERIES` de 0,0 à 9,0 inclus, `SECOND_SERIES` de 9,1 à 18,0 inclus. Un chiffre décimal maximum. Un compte avec licence seule n’obtient jamais un handicap arbitraire : renseigner un handicap valide avant inscription. L’inscription stocke le handicap événementiel ; une modification ultérieure du profil ne le change pas.

## Concurrence et historique

La transaction verrouille d’abord la ligne du tournoi avant de vérifier capacité, doublon, période et d’écrire. Les opérations d’annulation, modification de capacité et clôture utilisent le même verrou. Une contrainte unique sur l’identité active complète cette protection. Une annulation conserve la ligne, sa date et sa trace d’audit, libère la clé active et permet une nouvelle inscription si la période le permet. Les erreurs et contrôles existent côté serveur, pas seulement dans les boutons React.

## Sauvegarde et restauration

```sh
php scripts/database.php backup /chemin/prive/apex-2026-11-17.sql
php scripts/database.php verify /chemin/prive/apex-2026-11-17.sql
```

Le dossier privé doit déjà exister et être accessible uniquement aux opérateurs autorisés. Sous Windows, vérifier ses ACL NTFS avant exécution : `chmod(0600)` ne les remplace pas. La sauvegarde utilise `mysqldump --single-transaction --skip-add-drop-table --routines --events` et un fichier SHA-256 compagnon, refuse l’écrasement et les dossiers publics. Les tables non-InnoDB sont refusées, et aucune modification de schéma ne doit avoir lieu pendant la sauvegarde. Sur XAMPP Windows, les exécutables sont détectés dans `C:/xampp/mysql/bin`. Sinon les fournir par `MYSQLDUMP_BIN` / `MYSQL_BIN`. Les identifiants proviennent de la configuration Laravel et ne sont pas placés dans les arguments de commande.

Les sauvegardes contiennent des données personnelles et des secrets hachés : les conserver hors dépôt, accès restreint, idéalement chiffrées. Sauvegarder séparément les téléversements de `storage/app/public` et conserver la clé d’application de manière sécurisée. SHA-256 contrôle une corruption accidentelle, pas l’authenticité d’une sauvegarde reçue d’un tiers. Restaurer seulement une sauvegarde de confiance.

La restauration n’est pas une procédure d’annulation automatique des migrations. Faire valider l’intervention, vérifier la cible, activer `php artisan down`, arrêter les workers et interdire toute écriture ou opération de schéma concurrente pendant toute la restauration. Le script exige le mode maintenance et refuse toute base contenant des tables : il ne supprime et ne remplace aucune donnée existante. Après contrôles de recette, l’opérateur peut remettre l’application en service avec `php artisan up`.

```sh
php scripts/database.php restore /chemin/prive/apex-2026-11-17.sql --confirm-empty=nom_de_la_base_configuree
```

Utiliser uniquement une cible existante, vide et explicitement approuvée pour une restauration après incident. Le script ne crée pas une deuxième base. Après restauration, vérifier `migrate:status`, les comptes, les fichiers et les parcours de recette avant remise en service. Une restauration SQL complète n’est pas atomique : en cas d’échec, inspecter la cible partielle avant de recommencer.

## Récupération du mot de passe, sessions et e-mails

Le lien **Mot de passe oublié** envoie un code à six chiffres, valable dix minutes et limité à cinq essais. Le changement de mot de passe termine les sessions et révoque les jetons existants. Configurer un transport SMTP réel pour une recette de livraison. Le transport `log` du fichier d’exemple est refusé pour les codes de récupération.

Configurer l’inactivité dans **Paramètres** ou via les variables documentées dans le fichier d’environnement. Faire tourner le worker Laravel et le planificateur pour les e-mails d’inscription, leur reprise automatique en cas d’échec et le gel des handicaps à la clôture.

## Tests et recette

```sh
php artisan test
php scripts/test-concurrency.php --run
```

Depuis `frontend/` : `npm run build`. La suite PHPUnit utilise uniquement SQLite en mémoire ; elle ne doit jamais pointer vers la base métier avec `RefreshDatabase`. Le script T06, réservé à `local`/`testing`, utilise la base MariaDB configurée et deux processus HTTP Laravel indépendants. Il démontre deux requêtes HTTP bloquées simultanément par le même verrou de tournoi, une seule réponse `201`, une réponse `422` et une seule place occupée. Les vues `information_schema.INNODB_LOCKS/INNODB_LOCK_WAITS` sont aussi consultées lorsqu'elles exposent les attentes sur la version MariaDB utilisée. Il ajoute des données préfixées `APEX T06`, les conserve, et révoque uniquement ses propres jetons temporaires. Il ne crée ni nouvelle base ni tables de remplacement.

Les résultats réellement exécutés, les comptes de démonstration et les limites de recette sont consignés dans `ACCEPTANCE.md`. Un build réussi ne prouve pas à lui seul le fonctionnement mobile.

## Déploiement de démonstration

Voir le [guide de déploiement HTTPS et de restauration C5](../deployment/README.md).

Aucun hébergeur, domaine ni accès de publication n’a été fourni ; une URL publique ne peut pas être déduite. Le fonctionnement local n’est pas présenté comme une publication publique.

Sur la cible validée : sauvegarder, installer les dépendances verrouillées (`composer install --no-dev --optimize-autoloader`, `npm ci`), construire le frontend (`npm run build`), appliquer `php artisan migrate --force` après revue, puis `php artisan config:cache` et `php artisan route:cache`. Servir `backend/public` uniquement côté PHP et `frontend/dist` pour le frontend, avec repli SPA vers `index.html` et relais `/api`, `/sanctum`, `/storage`. Utiliser HTTPS, `APP_ENV=production`, `APP_DEBUG=false`, cookies sécurisés et origines CORS/Sanctum explicites. Ne pas modifier `APP_KEY` et ne pas utiliser le serveur Vite en production. Vérifier connexion/CSRF/déconnexion et toute la recette après publication. Ne pas activer les comptes de test connus sur un domaine public.
