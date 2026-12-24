import { expect, test } from '@playwright/test';

// Wallet Standard fixture inherited from wallet/tests/connect.spec.js.
// A connection must never request a signature or submit a transaction.
test('Wallet Adapter connects, copies and disconnects without signing or sending', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  const operations: string[] = [];
  const rpcRequests: string[] = [];
  await page.exposeFunction('recordTestOperation', (name: string) => { operations.push(name); });
  await page.route('https://api.devnet.solana.com/**', (route) => { rpcRequests.push(route.request().url()); return route.abort(); });
  await page.addInitScript(() => {
    type FixtureWindow = Window & { recordTestOperation: (name:string)=>Promise<void> };
    const fixtureWindow = window as unknown as FixtureWindow;
    const listeners = new Set<(event:{accounts:unknown[]})=>void>();
    const account = Object.freeze({ address:'11111111111111111111111111111111',publicKey:new Uint8Array(32),chains:['solana:devnet'],features:['solana:signTransaction','solana:signMessage','solana:signAndSendTransaction'] });
    let accounts:unknown[]=[];
    const change=(next:unknown[])=>{accounts=next;for(const listener of listeners)listener({accounts});};
    const fail=(name:string)=>async()=>{await fixtureWindow.recordTestOperation(name);throw new Error('Forbidden wallet operation in connect flow');};
    const wallet={ version:'1.0.0',name:'Tape Fixture',icon:'data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciPjwvc3ZnPg==',get accounts(){return accounts;},chains:['solana:devnet'],features:{
      'standard:connect':{version:'1.0.0',connect:async()=>{await fixtureWindow.recordTestOperation('connect');change([account]);return {accounts};}},
      'standard:disconnect':{version:'1.0.0',disconnect:async()=>{await fixtureWindow.recordTestOperation('disconnect');change([]);}},
      'standard:events':{version:'1.0.0',on:(event:string,listener:(event:{accounts:unknown[]})=>void)=>{if(event==='change')listeners.add(listener);return()=>listeners.delete(listener);}},
      'solana:signTransaction':{version:'1.0.0',supportedTransactionVersions:['legacy'],signTransaction:fail('transaction')},
      'solana:signMessage':{version:'1.0.0',signMessage:fail('message')},
      'solana:signAndSendTransaction':{version:'1.0.0',supportedTransactionVersions:['legacy'],signAndSendTransaction:fail('send')},
    }};
    window.addEventListener('wallet-standard:app-ready',(event)=>{(event as CustomEvent<{register:(wallet:unknown)=>void}>).detail.register(wallet);});
  });
  await page.goto('/protocole');
  await expect(page.getByText('Aucun portefeuille connecté')).toBeVisible();
  expect(operations).toEqual([]);
  await page.getByRole('button',{name:'Choisir un portefeuille'}).click();
  await page.getByRole('button',{name:/Tape Fixture/}).click();
  await page.getByRole('button',{name:'Connecter le portefeuille'}).click();
  await expect(page.getByText('Portefeuille connecté',{exact:true})).toBeVisible();
  await expect(page.getByRole('region',{name:'Adresse publique'})).toContainText('11111111111111111111111111111111');
  await page.getByRole('button',{name:'Copier l’adresse',exact:true}).click();
  await expect.poll(()=>page.evaluate(()=>navigator.clipboard.readText())).toBe('11111111111111111111111111111111');
  await page.getByRole('button',{name:'Déconnecter',exact:true}).click();
  await expect(page.getByText('Aucun portefeuille connecté')).toBeVisible();
  expect(operations).toEqual(['connect','disconnect']);
  expect(rpcRequests).toEqual([]);
});
