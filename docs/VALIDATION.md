# Recette TRADR SOL V1

Branche `feat/tradr-sol-v1`, base `74eab0a451584662f4c37a94e7749cb1dbd8afa8`. Les dossiers `wallet/`, `escrow/` et `proofs/` n’ont pas été modifiés.

## Environnement et contrôles

Vérification locale sous Linux, Node 24.22.3, PostgreSQL 19 embarqué (processus PostgreSQL réel), Chromium headless. Une alternative PostgreSQL 17 est fournie via Compose ; elle n’a pas été exécutée dans cet environnement sans Docker. La CI déclare PostgreSQL 17.

| Contrôle | Résultat local |
| --- | --- |
| Installation verrouillée `npm ci --ignore-scripts` | Réussie |
| Migrations répétées, seed fictif, inspect et métriques CLI | Réussis |
| `npm run typecheck` | Réussi |
| Moteur pur Vitest | 41 tests réussis |
| Intégration PostgreSQL | 6 tests réussis |
| `node --test proofs/settlement.test.mjs` | 5 tests réussis |
| `npm run build` | Réussi, pages et routes générées |
| Playwright sur build production local | 6 tests réussis (35,2 s) |

Commande qui exécute les 47 tests purs et DB, sur une DB locale dédiée, migrée et seedée :

```sh
cd apps/web
RUN_DB_TESTS=1 node --env-file=.env node_modules/vitest/vitest.mjs run
```

Les tests DB créent des participants temporaires, avancent l’horloge, puis nettoient et restaurent l’heure. Ne pas les lancer simultanément avec le worker ou les E2E.

## Garanties exercées

- Arithmétique long à 100 / stop95 / cible110 : 20 unités, frais6, cible +1,94 R, stop −1,06 R, gap92 après entrée −1,66 R. Short, Pass, NO_FILL, gaps, dernier close, plafond nominal et pas de quantité.
- Refus UTC exact à `lockAt`, soumission concurrente unique, reçu immuable au refresh, premier tick à +36 s, dernière bougie à replayEnd.
- Aucun plan d’autrui, classement actif, résultat non réglé ou date source dans les DTO publics. Contextes des manches suivantes masqués jusqu’à leur ouverture. Bougies strictement limitées au préfixe autorisé.
- Refus de règlement prématuré, deux workers concurrents et relance idempotente ; une ligne de résultat par plan.
- Classement par score net puis pire manche, égalité persistante partagée ; absence, Pass et NO_FILL distincts, qualification finale par trois plans et une exécution. Une régression DB vérifie également la somme et la pire manche avec 29 décimales de R, sans arrondi après vingt chiffres significatifs.

## Parcours navigateur et captures

```sh
cd apps/web
# Application démarrée avec npm start, DB locale dédiée migrée et seedée
E2E_ALLOW_DB_CLOCK=1 PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH=/usr/bin/chromium npm run test:e2e
```

Les six scénarios ont réussi sur Chromium headless, contre le build de production local : démo → connexion → plan → reçu immuable → replay → Tape → suivi → classement final ; démo sans écriture de compétition ; absence de débordement horizontal et focus clavier sur six écrans à 320, 390 et 1440 px ; Wallet Standard connecté/copié/déconnecté avec uniquement ces opérations, zéro signature, envoi ou RPC. Le slider du Tape rejoue 30 à 50 bougies après règlement. Les réponses API brutes, HTML et préchargements RSC sont vérifiés avant règlement, ainsi que les refus 400/401/403/429.

| Arena · 390 px | Tape · 390 px | Classement · 390 px |
| --- | --- | --- |
| ![Arena](screenshots/arena-390.png) | ![Tape](screenshots/tape-390.png) | ![Classement](screenshots/classement-390.png) |

[Classement desktop](screenshots/classement-desktop.png). Les barres de navigation fixes apparaissent à leur position dans le viewport dans les captures pleine page.

Le serveur local répond également sur l’adresse réseau de la machine, avec liaison `0.0.0.0:3000`. Après une suspension de cette machine, la DB embarquée doit être relancée avec `npm run db:local`. Le lanceur récupère uniquement le verrou de son propre cluster si le PID Linux est constaté zombie ; il ne touche pas à un serveur PostgreSQL actif.

## Limites explicites

Uniquement des données fictives générées localement. Aucun fournisseur historique réel ni licence tierce n’a été validé. L’import privé exige l’attestation de l’opérateur ; la liquidité réelle ne peut pas être établie à partir d’OHLC. Le catalogue admissible est limité à BTC/USD, ETH/USD, SOL/USD. La CLI borne le catalogue à 200 fenêtres admissibles par actif ; le flux Tape public aux 200 derniers résultats, tandis que le profil conserve son historique complet.

L’authentification locale permet inscription et connexion sans envoi d’e-mails ; aucun transport de vérification ou de récupération de mot de passe n’est configuré. Les quotas d’IP utilisent `x-real-ip` s’il est fourni, sinon un compartiment partagé : une éventuelle production devra définir son proxy de confiance et sa politique d’authentification. Aucun service distant ni secret distant n’a été configuré.

`npm audit --omit=dev --audit-level=high` ne signale aucun problème high/critical ; il signale 12 dépendances modérées transitives de la pile Solana de référence (`jayson` / `stream-json`, `uuid`), sans correctif amont proposé. Aucun appel RPC n’est nécessaire au parcours de compétition.

Pas de test sur iPhone ou Android physique. Pas de test de chaîne publique, de dépôt, d’ordre réel ou de déploiement. Aucun audit de sécurité ni reproductibilité du build Solana n’est affirmé. La CI est fournie ; ses exécutions distantes doivent être consultées sur la PR et ne sont pas assimilées aux résultats locaux.
