# Préparation du déploiement TRADR SOL

Cible préparée : un serveur Linux avec Docker Compose, un reverse proxy HTTPS et PostgreSQL 17 privé. L’image sert le web et la CLI compilée ; un second processus permanent règle les manches. Les commandes ci-dessous sont une procédure de publication à exécuter seulement sur la cible choisie. Aucun hébergeur, DNS, certificat public, registre d’images ou secret distant n’est configuré par ces fichiers.

## Livrable

- `apps/web/Dockerfile` : build isolé sans `.env`/données privées, sortie Next.js standalone, CLI compilée et utilisateur non-root. Pas de dépendances de test, de DB embarquée ni de source historique dans l’image finale.
- `deploy/compose.yaml` : DB privée sans port hôte, migration ponctuelle, web lié à localhost, worker permanent avec heartbeat et arrêt gracieux, commandes d’équipe via le service `ops`. Système de fichiers applicatif en lecture seule ; caches et heartbeat temporaires.
- `deploy/.env.example` : noms des variables, sans valeur secrète.
- `deploy/Caddyfile` : exemple HTTPS pour Caddy installé sur le serveur. Son chargement peut demander un certificat : il ne fait pas partie de la recette locale.
- `deploy/smoke.mjs` : recette isolée avec une DB jetable et des secrets éphémères locaux. Ne lit jamais `deploy/.env` et ne publie aucune image.

## Construire sans secrets

Depuis la racine du dépôt, avec Node 24 et Docker Compose v2 :

```sh
docker build -t tradr-sol:release apps/web
TRADR_IMAGE=tradr-sol:release node deploy/smoke.mjs
```

La recette utilise un projet Compose nommé `tradr-preflight-<pid>`, un volume propre et le port local 3137 (modifiable par `TRADR_SMOKE_PORT`). Elle supprime uniquement les conteneurs et le volume de ce projet de test à la fin. Les fenêtres fictives y sont générées aléatoirement à l’exécution dans la DB, sans fichier futur publié. Les éventuels fichiers de configuration éphémères sont dans `.local/`, ignoré par Git.

L’image est construite sans `BETTER_AUTH_SECRET` et sans connexion DB. Les secrets ne sont fournis qu’au démarrage. Sur un réseau qui intercepte TLS, utiliser le CA de ce réseau comme secret BuildKit temporaire ; ne pas désactiver la vérification TLS ni ajouter ce certificat à l’image livrée.

## Paramètres de la cible

Copier `deploy/.env.example` en `deploy/.env` et renseigner les valeurs directement sur la cible. Protéger ce fichier par les permissions du système ; il est ignoré par Git. Ne pas copier le `.env` ou la DB de développement.

| Variable | Contrat |
| --- | --- |
| `TRADR_IMAGE` | Tag de version immuable ou digest de l’image vérifiée. Le tag `release` sert au test local. |
| `POSTGRES_USER`, `POSTGRES_DB` | Rôle et base du pilote. |
| `POSTGRES_PASSWORD` | Nouvelle valeur privée ; ne pas réutiliser les identifiants locaux. |
| `DATABASE_URL` | URL PostgreSQL vers `db:5432` avec le même rôle/base/mot de passe ; encoder les caractères réservés du mot de passe. Pour une DB gérée externe, adapter Compose et utiliser TLS avec vérification du certificat de son fournisseur. |
| `BETTER_AUTH_URL` | Origine HTTPS canonique exacte, sans slash final ni chemin. |
| `BETTER_AUTH_SECRET` | Nouvelle valeur aléatoire privée de 32 caractères minimum, stable entre web et worker et entre redémarrages. Une rotation invalide les sessions. |
| `TRADR_TRUSTED_ORIGINS` | Vide par défaut ; éventuelles origines HTTPS exactes uniquement, sans wildcard. |
| `TRADR_TRUST_PROXY` | `1`, uniquement derrière le proxy qui écrase les en-têtes IP entrants. |
| `WEB_PORT` | Port d’écoute **localhost** du serveur, 3000 par défaut. |

Le contrôle de démarrage refuse les secrets de fixture, les paramètres manquants et les origines ambiguës. Les diagnostics ne reproduisent pas les valeurs des secrets. L’image fixe `NODE_ENV=production` et `TRADR_DEPLOYMENT=production`.

## Première publication, après choix de la cible

1. Préparer une DB neuve, la sauvegarde, l’origine HTTPS et les variables sur le serveur. Conserver l’image précédente si elle existe. Aucun compte Alice/Bob n’est créé en production.
2. Configurer le reverse proxy depuis `deploy/Caddyfile` et le domaine réel. Le web ne doit être joignable publiquement qu’à travers ce proxy. Il écrase `X-Real-IP`, `X-Forwarded-For` et `X-Forwarded-Proto` ; les clients ne peuvent pas choisir leur compartiment de quota. En présence d’un CDN/proxy supplémentaire, définir ses plages de confiance avant l’ouverture plutôt que de reprendre aveuglément ses en-têtes.
3. Charger l’image vérifiée sur le serveur et exécuter :

```sh
docker compose --env-file deploy/.env -f deploy/compose.yaml config --quiet
docker compose --env-file deploy/.env -f deploy/compose.yaml up -d --wait --wait-timeout 120 web worker
```

La migration s’exécute avant le web et le worker. Le démarrage ne lance ni seed, ni import, ni programmation automatique de challenge. `seed` et `clock` sont refusés en production. L’horloge d’une DB neuve reste à vitesse 1 en UTC.

Pour une mise à jour, sauvegarder d’abord la DB, arrêter le web et le worker, puis relancer explicitement la migration avec l’image candidate avant de redémarrer les services. Cela empêche de migrer sous un ancien worker actif :

```sh
docker compose --env-file deploy/.env -f deploy/compose.yaml stop web worker
docker compose --env-file deploy/.env -f deploy/compose.yaml run --rm ops node ops/team.mjs migrate
docker compose --env-file deploy/.env -f deploy/compose.yaml up -d --wait --wait-timeout 120 web worker
```

## Données privées et programmation

Le service d’équipe n’est pas accessible en HTTP. Monter le dossier autorisé via `TRADR_PRIVATE_DATA_DIR` (chemin hôte absolu) ; son contenu apparaît en lecture seule sous `/private-data` dans `ops`. Ne pas placer les fichiers dans `public/`, l’image ou un dépôt Git.

```sh
docker compose --env-file deploy/.env -f deploy/compose.yaml run --rm ops node ops/team.mjs validate /private-data/window.json --authorized
docker compose --env-file deploy/.env -f deploy/compose.yaml run --rm ops node ops/team.mjs import /private-data/window.json --authorized
docker compose --env-file deploy/.env -f deploy/compose.yaml run --rm ops node ops/team.mjs schedule --start 2027-01-01T12:00:00Z
docker compose --env-file deploy/.env -f deploy/compose.yaml run --rm ops node ops/team.mjs inspect
docker compose --env-file deploy/.env -f deploy/compose.yaml run --rm ops node ops/team.mjs metrics
```

Utiliser une date réelle future choisie par l’équipe, et au moins trois fenêtres non chevauchantes autorisées du même actif. Le format est décrit dans [WEB.md](WEB.md). Sans données importées, l’Arena annonce qu’aucun challenge n’est programmé et la démo autonome reste disponible.

## Santé et exploitation

- `/api/health/live` : HTTP 200 quand le serveur répond, sans requête DB.
- `/api/health/ready` : HTTP 200 uniquement si la DB et les tables indispensables sont disponibles ; en production, exige aussi vitesse 1 et une horloge DB à moins de 5 s du temps réel. Sinon 503 avec un message générique, sans dates sources, SQL ou identifiants de connexion.
- Worker : heartbeat privé mis à jour seulement après un cycle de règlement réussi. Le contrôle échoue après 30 s sans succès ; superviser l’état `unhealthy` et le retard de règlement. Docker redémarre un processus qui sort en erreur, pas un processus encore vivant mais `unhealthy`.
- Surveiller également la durée des règlements et les alertes DB/disque. Une sonde web seule ne prouve pas qu’un worker progresse.
- Un SIGTERM laisse terminer le règlement en cours ; la transaction et l’unicité des résultats protègent la reprise. La fenêtre d’arrêt configurée est de 30 s : dimensionner le worker si une très grosse manche ne tient plus dans ce délai.
- Les API actives/personnelles restent `no-store`. Ne pas ajouter de cache CDN sur `/api/`, `/arena`, `/tape` ou les pages de profils.
- Chaque processus limite son pool DB à 10 connexions, avec délais de connexion/requête. Prévoir la capacité DB avant d’augmenter le nombre de processus.

## Sauvegarde et retour arrière

Conserver des sauvegardes chiffrées hors du dépôt et tester une restauration sur une DB isolée. Elles contiennent e-mails, sessions et fenêtres privées. Pour produire une archive privée du PostgreSQL embarqué :

```sh
mkdir -p .local/backups
docker compose --env-file deploy/.env -f deploy/compose.yaml exec -T db pg_dump -U tradr -d tradr --format=custom > .local/backups/tradr.dump
```

Adapter le rôle et la base aux variables choisies. Avant de mettre une archive en service, la restaurer et rejouer les contrôles sur une base isolée. Aucune restauration destructive n’est automatisée ici.

Pour revenir en arrière : arrêter web/worker, remettre `TRADR_IMAGE` à l’image précédente, puis relancer ces deux services uniquement si le schéma reste compatible. Ne pas revenir à une migration SQL antérieure par suppression de tables. Si le schéma est incompatible, restaurer une sauvegarde validée dans une **nouvelle** DB, vérifier le règlement, puis basculer explicitement l’URL. Ne jamais utiliser `down --volumes` sur le projet de production.

## Décisions restantes avant ouverture publique

Hébergeur et origine HTTPS réels, secrets nouveaux, source de fenêtres autorisée, sauvegarde supervisée et compte opérateur. La vérification/récupération d’e-mail n’a toujours pas de transport configuré ; cela doit être décidé pour le pilote ou avant une ouverture large. Les 12 alertes modérées transitives Solana restent documentées, sans revendication d’audit. Aucune modification du protocole Solana, des fonds ou des références `wallet/`, `escrow/`, `proofs/` n’est nécessaire.
