import { test, expect } from '@playwright/test';
import { openApp, worldView, center, drag } from './helpers.js';

test('abre com a prancha de exemplo, sem erros nem violações de CSP', async ({ page }) => {
  const errors = await openApp(page);
  await expect(page.locator('#links g[data-link]')).toHaveCount(3);
  await expect(page.locator('#board-name')).toHaveValue('Prancha de exemplo');
  await page.waitForTimeout(500);
  expect(errors).toEqual([]);
});

test('escreve texto com duplo clique e mantém depois de recarregar', async ({ page }) => {
  await openApp(page);
  await page.mouse.dblclick(1180, 700);
  await expect(page.locator('.item.editing .txt')).toBeFocused();
  await page.keyboard.type('nota de teste');
  await page.keyboard.press('Escape');
  await expect(page.locator('.item.text', { hasText: 'nota de teste' })).toHaveCount(1);
  await page.waitForTimeout(700);
  await page.reload();
  await expect(page.locator('.item.text', { hasText: 'nota de teste' })).toHaveCount(1);
});

test('move um item arrastando e desfaz com Ctrl+Z', async ({ page }) => {
  await openApp(page);
  const img = page.locator('.item.image').first();
  const before = await img.boundingBox();
  const c = await center(img);
  await drag(page, c, { x: c.x + 80, y: c.y + 40 });
  const after = await img.boundingBox();
  expect(Math.abs(after.x - before.x - 80)).toBeLessThanOrEqual(2);
  await page.keyboard.press('Control+z');
  const undone = await img.boundingBox();
  expect(Math.abs(undone.x - before.x)).toBeLessThanOrEqual(1);
});

test('liga dois itens arrastando o ponto azul', async ({ page }) => {
  await openApp(page);
  await page.locator('.item.image').first().click({ position: { x: 30, y: 30 } });
  const handle = await center(page.locator('.item.sel .h-link'));
  const target = await center(page.locator('.item.f-preto'));
  await drag(page, handle, target);
  await expect(page.locator('#links g[data-link]')).toHaveCount(4);
});

test('clicar duas vezes na seta cria um ponto que pode ser arrastado', async ({ page }) => {
  await openApp(page);
  const pt = () => page.evaluate(() => {
    const p = document.querySelector('#links g[data-link] .hit'), q = p.getPointAtLength(p.getTotalLength() * 0.3), m = p.getScreenCTM();
    return { x: q.x * m.a + m.e, y: q.y * m.d + m.f };
  });
  const p1 = await pt();
  await page.mouse.click(p1.x, p1.y);
  await page.mouse.click(p1.x, p1.y);
  await expect(page.locator('#hsvg [data-h="p0"]')).toHaveCount(1);
  const d0 = await page.locator('#links g.sel .vis').getAttribute('d');
  const h = await center(page.locator('#hsvg [data-h="p0"] circle.v'));
  await drag(page, h, { x: h.x + 20, y: h.y + 80 });
  expect(await page.locator('#links g.sel .vis').getAttribute('d')).not.toBe(d0);
});

test('redimensionar pela borda esquerda move só aquela borda', async ({ page }) => {
  await openApp(page);
  await page.mouse.dblclick(1050, 600);
  await expect(page.locator('.item.editing .txt')).toBeFocused();
  await page.keyboard.type('Bloco');
  await page.keyboard.press('Escape');
  const box = page.locator('.item.text', { hasText: 'Bloco' });
  const b0 = await box.boundingBox();
  const h = await center(page.locator('.item.text.sel .h-r.w'));
  await drag(page, h, { x: h.x - 100, y: h.y });
  const b1 = await box.boundingBox();
  // tolerância de 2 px: o quadro arredonda coordenadas no zoom atual
  expect(Math.abs(b1.x - (b0.x - 100))).toBeLessThanOrEqual(2);
  expect(Math.abs(b1.x + b1.width - (b0.x + b0.width))).toBeLessThanOrEqual(2);
  expect(Math.abs(b1.y - b0.y)).toBeLessThanOrEqual(2);
});

test('botão direito arrasta o quadro', async ({ page }) => {
  await openApp(page);
  const v0 = await worldView(page);
  await page.mouse.move(700, 650);
  await page.mouse.down({ button: 'right' });
  await page.mouse.move(600, 600, { steps: 5 });
  await page.mouse.up({ button: 'right' });
  const v1 = await worldView(page);
  expect(v1.x).not.toBe(v0.x);
});
