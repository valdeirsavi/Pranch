import { expect } from '@playwright/test';

/** Abre o app numa sessão limpa e falha o teste se houver erro de script ou violação de CSP. */
export async function openApp(page) {
  const errors = [];
  page.on('pageerror', e => errors.push(String(e)));
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  await page.goto('/');
  await expect(page.locator('.item')).toHaveCount(6); // prancha de exemplo
  return errors;
}

export async function worldView(page) {
  return page.evaluate(() => {
    const m = /translate\(([-\d.]+)px, ?([-\d.]+)px\) scale\(([-\d.]+)\)/.exec(document.getElementById('world').style.transform);
    return m ? { x: +m[1], y: +m[2], k: +m[3] } : null;
  });
}

export async function center(locator) {
  const b = await locator.boundingBox();
  return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
}

export async function drag(page, from, to, steps = 8) {
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(to.x, to.y, { steps });
  await page.mouse.up();
}
