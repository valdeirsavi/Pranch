import { test, expect } from '@playwright/test';
import { openApp } from './helpers.js';

// Teste de estresse: centenas de ações aleatórias (mas reprodutíveis pela semente) não podem
// gerar erro de script nem coordenadas inválidas. Achou o bug do botão Rótulo na v0.1.0.
for (const seed of [3, 7]) {
  test(`ações aleatórias não quebram o app (semente ${seed})`, async ({ page }) => {
    test.setTimeout(120_000);
    const errors = await openApp(page);
    let s = seed * 9973;
    const r = n => { s = (s * 16807) % 2147483647; return s % n; };
    const keys = ['v', 'h', 't', 'l', 'f', '[', ']', 'Delete', 'Escape', 'Enter', 'ArrowLeft', 'ArrowDown', 'Control+z', 'Control+Shift+z', 'Control+d', 'Control+a', 'a', ' '];
    for (let i = 0; i < 300; i++) {
      const x = 70 + r(1200), y = 10 + r(740), k = r(12);
      if (k < 3) await page.mouse.click(x, y);
      else if (k < 5) {
        await page.mouse.move(x, y);
        await page.mouse.down({ button: r(4) === 0 ? 'right' : 'left' });
        await page.mouse.move(70 + r(1200), 10 + r(740), { steps: 3 });
        await page.mouse.up({ button: 'left' });
        await page.mouse.up({ button: 'right' });
      } else if (k < 6) await page.mouse.dblclick(x, y);
      else if (k < 9) await page.keyboard.press(keys[r(keys.length)]);
      else if (k < 10) await page.mouse.wheel(0, r(600) - 300);
      else if (k < 11) await page.keyboard.type('xy');
      else {
        const c = page.locator('#ctx.on button, #ctx.on input');
        const n = await c.count();
        if (n) await c.nth(r(n)).click({ timeout: 300 }).catch(() => {});
      }
    }
    const bad = await page.evaluate(() =>
      [...document.querySelectorAll('.item')].some(e => /NaN|Infinity/.test(e.style.cssText)) ||
      /NaN/.test(document.getElementById('world').style.transform) ||
      [...document.querySelectorAll('#links path')].some(e => /NaN/.test(e.getAttribute('d'))));
    expect(bad).toBe(false);
    expect(errors).toEqual([]);
  });
}
