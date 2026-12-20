import { expect, test } from '@playwright/test';

const address = '11111111111111111111111111111111';

test('380 px: disconnect state is accessible without leaking horizontal overflow', async ({ page }) => {
  await page.setViewportSize({ width: 380, height: 800 });
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Portefeuille', exact: true })).toBeVisible();
  await expect(page.getByText('SOLANA DEVNET')).toBeVisible();
  await expect(page.getByRole('status')).toHaveText('Aucun portefeuille connecté');
  await expect(page.getByText('Aucune signature', { exact: false })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(380);
});

test('manual Wallet Standard connect, copy, disconnect without signing or sending', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  const calls = [];
  const rpcRequests = [];
  await page.exposeFunction('recordTestOperation', name => { calls.push(name); });
  await page.route('https://api.devnet.solana.com/**', route => {
    rpcRequests.push(route.request().url());
    return route.abort();
  });
  await page.addInitScript(testAddress => {
    const listeners = new Set();
    const account = Object.freeze({
      address: testAddress,
      publicKey: new Uint8Array(32),
      chains: ['solana:devnet'],
      features: ['solana:signTransaction', 'solana:signMessage', 'solana:signAndSendTransaction'],
    });
    let accounts = [];
    function change(next) {
      accounts = next;
      for (const listener of listeners) listener({ accounts });
    }
    const failIfCalled = name => async () => {
      await window.recordTestOperation(name);
      throw new Error('unexpected operation');
    };
    const wallet = {
      version: '1.0.0',
      name: 'Tape Fixture',
      icon: 'data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciPjwvc3ZnPg==',
      get accounts() { return accounts; },
      chains: ['solana:devnet'],
      features: {
        'standard:connect': { version: '1.0.0', connect: async () => {
          await window.recordTestOperation('connect');
          change([account]);
          return { accounts };
        } },
        'standard:disconnect': { version: '1.0.0', disconnect: async () => {
          await window.recordTestOperation('disconnect');
          change([]);
        } },
        'standard:events': { version: '1.0.0', on: (event, listener) => {
          if (event === 'change') listeners.add(listener);
          return () => listeners.delete(listener);
        } },
        'solana:signTransaction': { version: '1.0.0', supportedTransactionVersions: ['legacy'], signTransaction: failIfCalled('transaction') },
        'solana:signMessage': { version: '1.0.0', signMessage: failIfCalled('message') },
        'solana:signAndSendTransaction': { version: '1.0.0', supportedTransactionVersions: ['legacy'], signAndSendTransaction: failIfCalled('send') },
      },
    };
    window.addEventListener('wallet-standard:app-ready', event => event.detail.register(wallet));
  }, address);

  await page.goto('/');
  await expect(page.getByRole('status')).toHaveText('Aucun portefeuille connecté');
  expect(calls).toEqual([]);
  await page.getByRole('button', { name: 'Choisir un portefeuille' }).click();
  await page.getByRole('button', { name: /Tape Fixture/ }).click();
  await page.getByRole('button', { name: 'Connecter le portefeuille' }).click();
  await expect(page.getByRole('status')).toHaveText('Portefeuille connecté');
  await expect(page.getByRole('region', { name: 'Adresse publique' })).toContainText(address);
  await page.getByRole('button', { name: 'Copier l’adresse' }).click();
  await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toBe(address);
  await page.getByRole('button', { name: 'Déconnecter' }).click();
  await expect(page.getByRole('status')).toHaveText('Aucun portefeuille connecté');
  await expect(page.getByRole('region', { name: 'Adresse publique' })).toHaveCount(0);
  expect(calls).toEqual(['connect', 'disconnect']);
  expect(rpcRequests).toEqual([]);
});
