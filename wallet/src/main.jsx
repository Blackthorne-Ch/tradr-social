import { useState } from 'react';
import { createRoot } from 'react-dom/client';
import { ConnectionProvider, WalletProvider, useWallet } from '@solana/wallet-adapter-react';
import { WalletModalProvider, BaseWalletMultiButton } from '@solana/wallet-adapter-react-ui';
import '@solana/wallet-adapter-react-ui/styles.css';
import './style.css';

const DEVNET_RPC = 'https://api.devnet.solana.com';
const DISCOVER_STANDARD_WALLETS = [];
const BUTTONS = {
  'change-wallet': 'Changer de portefeuille',
  connecting: 'Connexion…',
  'copy-address': 'Copier l’adresse',
  copied: 'Adresse copiée',
  disconnect: 'Déconnecter',
  'has-wallet': 'Connecter le portefeuille',
  'no-wallet': 'Choisir un portefeuille',
};

export function WalletPanel() {
  const { publicKey, connected, connecting, disconnect, disconnecting } = useWallet();
  const [copyStatus, setCopyStatus] = useState(null);
  // A connected adapter exposes a public address; it does not authenticate a TRADR account.
  const address = connected ? publicKey?.toBase58() : undefined;
  async function copyAddress() {
    if (!address) return;
    try {
      await navigator.clipboard.writeText(address);
      setCopyStatus({ address, message: 'Adresse copiée.' });
    } catch {
      setCopyStatus({ address, message: 'Copie automatique indisponible. Sélectionne l’adresse ci-dessus.' });
    }
  }
  return (
    <main>
      <header className="masthead">
        <a href="./" aria-label="TRADR Tape, accueil">TRADR <b>TAPE</b></a>
        <span className="lane">SOLANA DEVNET</span>
      </header>
      <article className="ticket" aria-labelledby="heading">
        <p className="eyebrow">PIT WALL <span aria-hidden="true">//</span> ZONE DE TEST</p>
        <h1 id="heading">Portefeuille</h1>
        <p className="lede">Connecte un portefeuille Solana pour afficher son adresse publique.</p>
        {!address && <BaseWalletMultiButton className="tradr-connect" labels={BUTTONS} />}
        <p className="state" role="status">{address ? 'Portefeuille connecté' : connecting ? 'Connexion en cours' : 'Aucun portefeuille connecté'}</p>
        {address && (
          <section className="address" aria-label="Adresse publique">
            <h2>Adresse publique</h2>
            <code>{address}</code>
            <div className="actions">
              <button type="button" onClick={copyAddress}>Copier l’adresse</button>
              <button type="button" disabled={disconnecting} onClick={() => {
                setCopyStatus(null);
                disconnect().catch(() => { /* WalletProvider emits a safe error. */ });
              }}>Déconnecter</button>
            </div>
            {copyStatus?.address === address && <p className="copy-status" aria-live="polite">{copyStatus.message}</p>}
          </section>
        )}
        <p className="boundary">Aucune signature, transaction ni demande de dépôt. La connexion seule ne lie pas cette adresse au classement et n’ouvre aucun droit à un prix.</p>
      </article>
    </main>
  );
}

function App() {
  const [errored, setErrored] = useState(false);
  return (
    <ConnectionProvider endpoint={DEVNET_RPC}>
      <WalletProvider
        wallets={DISCOVER_STANDARD_WALLETS}
        autoConnect={false}
        localStorageKey="tradr-tape-test-wallet-v1"
        onError={() => setErrored(true)}
      >
        <WalletModalProvider>
          <WalletPanel />
          {errored && (
            <div className="error" role="alert">
              <span>Le portefeuille n’a pas pu être connecté. Réessaie depuis ton portefeuille de test.</span>
              <button type="button" onClick={() => setErrored(false)}>Fermer</button>
            </div>
          )}
        </WalletModalProvider>
      </WalletProvider>
    </ConnectionProvider>
  );
}

createRoot(document.getElementById('root')).render(<App />);
