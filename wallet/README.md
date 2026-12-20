# TRADR TAPE / connexion Solana de test

Démo d’intégration mobile-first pour la DA Pit Wall et modèle d’intégration React. Elle n’est pas le MVP Arena complet. Elle utilise [l’adaptateur React officiel](https://solana.com/developers/cookbook/wallets/connect-wallet-react) et la découverte Wallet Standard.

## Lancer localement

Node ≥ 22.12.0, puis :

```sh
npm ci
npm run dev
npm run build
npm test
```

Pour les tests navigateur : `npx playwright install chromium`, ou `CHROMIUM_PATH=/usr/bin/chromium npm test` pour un Chromium installé localement. Le wallet synthétique de test ne possède pas de clé privée et ne fait aucun appel réseau. Pour une vérification manuelle, ouvrir l’URL locale dans un navigateur muni d’un wallet Wallet Standard, sélectionner un compte de test, vérifier l’adresse, copier puis déconnecter. Le parcours dans Phantom/Solflare sur iPhone nécessite un test physique distinct.

## Frontière de sécurité

- RPC fixé à Solana Devnet, aucune bascule mainnet. La connexion n’atteste pas le réseau choisi dans le wallet ; l’adresse publique est la même d’un environnement à l’autre.
- Pas de demande de signature, transaction, solde, dépôt, envoi ou transfert. Pas de clé privée, pas d’analytique. L’adaptateur peut mémoriser le nom du wallet sélectionné ; reconnexion automatique désactivée.
- L’adresse affichée n’est jamais une connexion au compte TRADR. Une liaison ultérieure doit vérifier côté serveur la preuve de contrôle d’une adresse via un protocole établi comme Sign In With Solana, un challenge à usage unique et à durée courte, cohérent avec le domaine et la session authentifiée. Ne pas accepter l’adresse envoyée par le client comme preuve d’identité.
- Aucun lien au score, aucun claim, aucune intégration mainnet. Cette démo peut être testée sans RPC ni fonds.

## Vérification de cette version

- `npm run build` réussi.
- Deux tests Playwright sur Chromium : état déconnecté à 380 px sans débordement ; connexion manuelle, adresse copiée et déconnexion avec fixture Wallet Standard, aucun appel de signature, d’envoi ou de RPC.
- `npm audit --omit=dev` a relevé 12 entrées modérées liées à l’arbre de dépendances, 0 élevée et 0 critique. Les avis racines remontent via `@solana/web3.js` v1 → `jayson` → `stream-json` et `uuid`. Le parcours testé ne déclenche pas d’appel RPC ; ne pas supposer que cela tient lieu de remédiation. Avant d’ajouter une interaction réelle ou un environnement de production, migrer/réévaluer la dépendance et refaire la vérification.
