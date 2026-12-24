# TRADR SOL V1 · TRADR TAPE

Application locale gratuite de replay, dans `apps/web`. Aucun dépôt, aucun ordre réel, aucun prix monétaire. Les fenêtres du seed sont fictives et générées aléatoirement à l’exécution dans PostgreSQL. Elles ne constituent pas un flux historique. La démo sans compte reste séparée du challenge et ne produit aucun score officiel.

## Démarrage depuis un clone neuf

Node >=22.12, npm, PostgreSQL. Depuis la racine :

```sh
cd apps/web
npm ci
cp .env.example .env
```

Remplacer `BETTER_AUTH_SECRET` dans `.env` par une valeur locale aléatoire d’au moins 32 caractères (par exemple `openssl rand -base64 48`). Ne pas envoyer cette valeur à un service distant. Pour une prévisualisation privée, ajouter son origine HTTPS exacte dans `TRADR_TRUSTED_ORIGINS` (liste séparée par virgules, sans chemin ni wildcard). L’origine locale de `BETTER_AUTH_URL` reste autorisée.

Choisir une seule DB :

```sh
# Option A : sans Docker ni installation système (terminal dédié, utilisateur non-root)
npm run db:local
# Option B : depuis la racine du dépôt, avec Docker Compose
# docker compose up -d db
```

Dans un autre terminal, `apps/web` :

```sh
npm run cli -- migrate
npm run cli -- seed
npm run cli -- clock --speed 60
npm run cli -- worker
```

Puis, dans un autre terminal :

```sh
npm run dev
```

Ouvrir http://localhost:3000. Le seed crée une édition fictive réglée pour découvrir Tape et profils, puis programme un challenge local à H+1 minute. À vitesse 60, une heure virtuelle dure une minute réelle ; les échéances et règles restent identiques. Deux comptes locaux : `alice@example.test` et `bob@example.test`, mot de passe `Tradr-demo-2026!`. Ces identifiants sont uniquement des fixtures locales. L’inscription est disponible avec un pseudo unique ; l’e-mail n’apparaît jamais dans les DTO publics.

Le serveur dev écoute sur `0.0.0.0`. La DB embarquée écoute seulement sur `127.0.0.1`. Ne pas exposer les identifiants de développement. En mode normal : `npm run cli -- clock --speed 1`. Un redémarrage ne remet pas l’heure ou les plans à zéro. Pour un build local : `npm run build`, puis `npm start` (garder le worker actif).

## CLI d’équipe, aucune route admin

```sh
npm run cli -- inspect
npm run cli -- metrics
npm run cli -- settle                     # rounds arrivés à échéance uniquement
npm run cli -- settle ROUND_ID            # refus si prématuré, relance idempotente
npm run cli -- schedule --start 2027-01-01T12:00:00Z
npm run cli -- clock --speed 60 --at 2027-01-01T12:00:00Z
npm run cli -- validate .local/private/window.json --authorized
npm run cli -- import .local/private/window.json --authorized
```

Format d’import privé : objet `{ "asset": "SOL/USD", "authorized": true, "sourceLabel": "origine/licence", "minStop": "0.01", "candles": [...] }`. Chaque fenêtre contient exactement 50 bougies (30 de contexte, 20 futures), de forme `{ "seq": 0, "ts_utc": "2020-01-01T00:00:00Z", "open": "100", "high": "101", "low": "99", "close": "100" }`. Prix en chaînes décimales, séquences contiguës, intervalle constant, UTC, OHLC cohérents. La commande refuse une source non explicitement autorisée. Garder les fichiers sous `.local/private/` (ignoré) ou hors dépôt, jamais sous `public/`. N’utiliser que des données dont la publication est autorisée.

La programmation effectue un tirage uniforme entre actifs admissibles puis entre triplets non chevauchants du même actif. Le journal serveur conserve les candidats et le choix. L’actif précédent est exclu quand un autre est admissible. Les fenêtres déjà utilisées et leurs chevauchements sont exclus. Sans triplet admissible, le report et sa raison sont journalisés. La liquidité n’est pas inférée des OHLC : le catalogue limité à BTC/USD, ETH/USD, SOL/USD exige une validation humaine de la source autorisée. Pas d’API live.

## Règles et frontières

- Un actif par heure, trois manches consécutives de 20 min : 4 min de soumission, 12 min de replay, 4 min de débrief. Première bougie future à lock+36 s, vingtième à replayEnd. Horloge UTC PostgreSQL ; affichage local dans le navigateur.
- Un plan immuable par joueur/manche. Long, Short ou Pass explicite. À `now >= lockAt`, refus. Entrée au premier open futur, bracket devenu invalide : NO_FILL sans frais.
- Capital de référence 10 000, risque 100, quantité arrondie vers le bas au pas `0.000001`, nominal plafonné au capital, sans levier ni composition.
- Frais simulés de 0,30 % du nominal exécuté à l’ouverture, une seule fois. Stop prioritaire si stop et cible sont touchés dans la même bougie ; gap défavorable au stop à l’open, gap favorable limité à la cible. Score net / 100.
- Seuls les préfixes autorisés sortent du serveur, sans dates sources. Aucun résultat ni plan d’autrui avant le règlement. Les réponses privées et actives utilisent `no-store`. Le règlement transactionnel verrouille la manche et publie tous ses résultats ensemble. Un worker en retard affiche « Calcul du classement ».
- Classement par somme de R net puis meilleure pire manche ; égalités persistantes partagées. Au final, trois plans et au moins un trade exécuté requis. Absence, Pass et NO_FILL sont distincts.
- Better Auth gère les sessions en DB et les mots de passe. Validation des schémas, origine des mutations et quotas en DB. Le profil est un pseudo, pas une adresse de wallet déclarée. Le texte utilisateur est affiché comme texte, sans HTML.

## Préparation de production

Voir [DEPLOYMENT.md](DEPLOYMENT.md) pour l’image Docker, le worker, les migrations, les sondes de santé et le retour arrière. Ces fichiers ne publient pas l’application.

## Solana

Le composant Wallet Adapter reprend `wallet/src/main.jsx` : connexion optionnelle et manuelle, copie d’adresse, déconnexion. Il ne demande ni signature ni transaction et ne lie pas l’adresse au profil. `escrow/`, `proofs/` et `wallet/` restent conservés comme références publiques. Le protocole est **non déployé**, expérimental et non audité. Le test SBF local utilisait un lock différent du lock public : aucune reproductibilité du build déployable n’est affirmée.

## Vérification

```sh
npm run typecheck
npm test
# DB dédiée de recette, migrée + seedée (test change/restaure l’horloge) :
RUN_DB_TESTS=1 node --env-file=.env node_modules/vitest/vitest.mjs run
npm run build
# Serveur démarré, DB dédiée migrée + seedée ; avance durablement l’horloge de cette DB
npx playwright install chromium
E2E_ALLOW_DB_CLOCK=1 npm run test:e2e
# Variante si Chromium est déjà installé :
# E2E_ALLOW_DB_CLOCK=1 PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH=/usr/bin/chromium npm run test:e2e
# Depuis la racine, référence publique existante :
node --test proofs/settlement.test.mjs
```

Les tests de DB modifient une base locale dédiée de recette : ne jamais les exécuter contre une DB utilisée par d’autres personnes. Voir [VALIDATION.md](VALIDATION.md) pour les commandes réellement exécutées, captures et limites.
