import { expect, test } from '@playwright/test';

test('390px: standalone fictitious demo locks a plan then replays without competition writes', async ({page})=>{
  const competitionWrites:string[]=[];
  page.on('request',(request)=>{if(request.method()!=='GET' && request.url().includes('/api/'))competitionWrites.push(request.url());});
  await page.goto('/demo');
  await expect(page.getByRole('radio',{name:/Long/})).toBeChecked();
  await page.getByRole('button',{name:'Verrouiller mon plan',exact:true}).click();
  await page.getByRole('button',{name:'Confirmer mon plan',exact:true}).click();
  await expect(page.getByText('Plan verrouillé · Démo',{exact:false})).toBeVisible();
  await page.getByRole('button',{name:'Lancer le replay accéléré',exact:true}).click();
  await expect(page.getByText('LE TAPE · RÉSULTAT FICTIF',{exact:true})).toBeVisible();
  expect(competitionWrites).toEqual([]);
  await page.getByRole('link',{name:'Entrer dans l’Arena',exact:true}).click();
  await expect(page).toHaveURL(/\/arena$/);
});

for (const width of [320,390,1440]) {
  test(`${width}px: responsive screens stay within viewport and keyboard focus is visible`,async({page})=>{
    await page.setViewportSize({width,height:900});
    for (const route of ['/','/arena','/tape','/classement','/demo','/protocole']) {
      await page.goto(route);
      await expect(page.locator('h1')).toBeVisible();
      expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
      await page.keyboard.press('Tab');
      await expect(page.locator(':focus')).toBeVisible();
    }
  });
}
