'use client';
// Adapted from the preserved wallet/src/main.jsx Wallet Adapter reference.
import { useState } from 'react';
import { ConnectionProvider, WalletProvider, useWallet } from '@solana/wallet-adapter-react';
import { WalletModalProvider, BaseWalletMultiButton } from '@solana/wallet-adapter-react-ui';
import '@solana/wallet-adapter-react-ui/styles.css';
const labels = {'change-wallet':'Changer de portefeuille',connecting:'Connexion…','copy-address':'Copier l’adresse',copied:'Adresse copiée',disconnect:'Déconnecter','has-wallet':'Connecter le portefeuille','no-wallet':'Choisir un portefeuille'};
function WalletPanel() {
  const {publicKey, connected, connecting, disconnect, disconnecting} = useWallet();
  const [message,setMessage] = useState('');
  const address = connected ? publicKey?.toBase58() : undefined;
  return <section className="panel wallet-panel" aria-labelledby="wallet-heading">
    <p className="eyebrow">SOLANA DEVNET · OPTIONNEL</p><h2 id="wallet-heading">Portefeuille</h2>
    {!address && <BaseWalletMultiButton labels={labels}/>}
    <p role="status">{address?'Portefeuille connecté':connecting?'Connexion en cours':'Aucun portefeuille connecté'}</p>
    {address && <section aria-label="Adresse publique"><code style={{overflowWrap:'anywhere'}}>{address}</code><div className="actions">
      <button onClick={async()=>{try{await navigator.clipboard.writeText(address);setMessage('Adresse copiée.');}catch{setMessage('Sélectionne l’adresse pour la copier.');}}}>Copier l’adresse</button>
      <button disabled={disconnecting} onClick={()=>{setMessage('');void disconnect().catch(()=>setMessage('Déconnexion impossible.'));}}>Déconnecter</button>
    </div></section>}
    <p aria-live="polite">{message}</p><p className="muted">Aucune signature, transaction ni demande de dépôt. La connexion seule ne lie pas cette adresse à ton profil ou au classement.</p>
  </section>;
}
export function Wallet() {
  const [error,setError] = useState(false);
  return <ConnectionProvider endpoint="https://api.devnet.solana.com"><WalletProvider wallets={[]} autoConnect={false} localStorageKey="tradr-tape-test-wallet-v1" onError={()=>setError(true)}><WalletModalProvider>
    <WalletPanel/>{error && <p role="alert">Le portefeuille n’a pas pu être connecté. Réessaie depuis ton portefeuille de test.</p>}
  </WalletModalProvider></WalletProvider></ConnectionProvider>;
}
export default Wallet;
