import { test, expect } from '@playwright/test';
import { openApp, center } from './helpers.js';

test('duplo clique no rótulo de uma seta já selecionada abre a edição', async ({ page }) => {
  await openApp(page);
  const lbl = page.locator('.lbl', { hasText: 'mesma modulação' });
  const c = await center(lbl);
  await page.mouse.click(c.x, c.y);
  await expect(page.locator('#links g.sel')).toHaveCount(1);
  await page.mouse.dblclick(c.x, c.y);
  await expect(page.locator('.lbl[contenteditable="true"]')).toBeFocused();
});

test('HTML injetado num bloco em edição não sobrevive ao fim da edição', async ({ page }) => {
  await openApp(page);
  await page.mouse.dblclick(1180, 700);
  const t = page.locator('.item.editing .txt');
  await expect(t).toBeFocused();
  await page.keyboard.type('abc');
  // simula formatação/colagem rica em navegadores sem contenteditable="plaintext-only"
  await t.evaluate(el => { el.innerHTML = '<b>abc</b><img src="x">'; });
  await page.keyboard.press('Escape');
  const box = page.locator('.item.text', { hasText: 'abc' }).last();
  await expect(box.locator('.txt *')).toHaveCount(0);
});

test('soltar um arquivo fora do quadro não tira o app da tela', async ({ page }) => {
  await openApp(page);
  const prevented = await page.evaluate(() => {
    const dt = new DataTransfer(); dt.items.add(new File(['x'], 'a.html', { type: 'text/html' }));
    const ev = new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: dt });
    document.getElementById('modal').dispatchEvent(ev);
    return ev.defaultPrevented;
  });
  expect(prevented).toBe(true);
});

test('atalhos continuam funcionando depois de usar o controle de tamanho', async ({ page }) => {
  await openApp(page);
  await page.locator('.item.text').first().click({ position: { x: 12, y: 8 } });
  const r = page.locator('#ctx input[data-act="fs"]');
  await r.focus();
  await r.evaluate(el => { el.value = 40; el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); });
  await page.keyboard.press('Delete');
  await expect(page.locator('.item')).toHaveCount(5);
});

test('botão Rótulo cria e edita o rótulo de uma seta sem rótulo', async ({ page }) => {
  const errors = await openApp(page);
  // a segunda seta do exemplo não tem rótulo
  const pt = await page.evaluate(() => {
    const p = document.querySelectorAll('#links g[data-link] .hit')[1], q = p.getPointAtLength(p.getTotalLength() * 0.3), m = p.getScreenCTM();
    return { x: q.x * m.a + m.e, y: q.y * m.d + m.f };
  });
  await page.mouse.click(pt.x, pt.y);
  await page.locator('#ctx button[data-act="label"]').click();
  await expect(page.locator('.lbl[contenteditable="true"]')).toBeFocused();
  await page.keyboard.type('nova relação');
  await page.keyboard.press('Enter');
  await expect(page.locator('.lbl', { hasText: 'nova relação' })).toHaveCount(1);
  expect(errors).toEqual([]);
});
