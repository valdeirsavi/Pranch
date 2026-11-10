import { test, expect, _electron as electron } from '@playwright/test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

// Abre o app de desktop compilado e confere que ele carrega, salva e não acessa a rede.
// Rode com: npm run build && npm run test:desktop  (no Linux sem tela: xvfb-run -a npm run test:desktop)
test('app de desktop abre a prancha com as proteções ativas', async () => {
  // Como root (contêineres), o Electron só abre sem o sandbox do sistema; usuários normais não passam por aqui.
  const asRoot = typeof process.getuid === 'function' && process.getuid() === 0;
  const userData = fs.mkdtempSync(path.join(os.tmpdir(), 'pranch-test-'));
  const app = await electron.launch({ args: asRoot ? ['--no-sandbox', '.'] : ['.'], env: { ...process.env, PRANCH_USER_DATA: userData, NODE_OPTIONS: '' } });
  const win = await app.firstWindow();
  const errors = [];
  win.on('pageerror', e => errors.push(String(e)));
  win.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });

  await expect(win.locator('.item')).toHaveCount(6, { timeout: 15_000 });
  expect(win.url()).toBe('app://pranch/index.html');

  // A página não tem acesso ao Node.js.
  expect(await win.evaluate(() => typeof require === 'undefined' && typeof process === 'undefined')).toBe(true);

  // Requisições de rede são bloqueadas.
  const blocked = await win.evaluate(async () => {
    try { await fetch('https://example.com'); return false; } catch (e) { return true; }
  });
  expect(blocked).toBe(true);

  // Salvamento local funciona.
  const { w, h } = await win.evaluate(() => ({ w: innerWidth, h: innerHeight }));
  await win.mouse.dblclick(w - 90, h - 150);
  await expect(win.locator('.item.editing .txt')).toBeFocused();
  await win.keyboard.type('desktop ok');
  await win.keyboard.press('Escape');
  await expect(win.locator('.item.text', { hasText: 'desktop ok' })).toHaveCount(1);
  await expect(win.locator('#status')).toContainText('Salvo neste computador', { timeout: 5_000 });

  // Erros esperados: a tentativa de fetch acima, barrada pela CSP.
  expect(errors.filter(e => !/example\.com|Content Security Policy|Failed to fetch/i.test(e))).toEqual([]);
  await app.close();
  fs.rmSync(userData, { recursive: true, force: true });
});
