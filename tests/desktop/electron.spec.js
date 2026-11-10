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
    try { await fetch('https://example.com'); return false; } catch { return true; }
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

  // Cabeçalhos de segurança do protocolo interno e bloqueio de caminhos fora do app.
  const sec = await app.evaluate(async ({ session }) => {
    const r = await session.defaultSession.fetch('app://pranch/index.html');
    const t = await session.defaultSession.fetch('app://pranch/%2e%2e/package.json').then(x => x.status, () => 'erro');
    const p = await session.defaultSession.fetch('app://pranch/index.html', { method: 'POST', body: 'x' }).then(x => x.status, () => 'erro');
    return { csp: r.headers.get('content-security-policy'), nosniff: r.headers.get('x-content-type-options'), traversal: t, post: p };
  });
  // A página não consegue nem buscar arquivos do próprio app: a CSP proíbe qualquer conexão.
  expect(await win.evaluate(() => fetch('app://pranch/index.html').then(() => 'ok', () => 'bloqueado'))).toBe('bloqueado');
  expect(sec.post === 'erro' || sec.post === 405).toBe(true);
  expect(sec.csp).toContain("default-src 'none'");
  expect(sec.nosniff).toBe('nosniff');
  expect(sec.traversal === 'erro' || sec.traversal >= 400).toBe(true);

  // Baixar PNG funciona no desktop (salvando numa pasta temporária em vez de abrir o diálogo).
  const saveDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pranch-dl-'));
  await app.evaluate(({ session }, dir) => {
    session.defaultSession.prependListener('will-download', (_e, item) => item.setSavePath(dir + '/' + item.getFilename()));
  }, saveDir);
  await win.keyboard.press('Escape'); // limpa a seleção para baixar a prancha inteira
  await win.locator('#btn-save').click();
  await win.locator('#xmenu [data-fmt="png"]').click();
  await expect.poll(() => fs.readdirSync(saveDir).filter(f => f.endsWith('.png') && fs.statSync(path.join(saveDir, f)).size > 10_000).length, { timeout: 15_000 }).toBe(1);
  fs.rmSync(saveDir, { recursive: true, force: true });

  // Erros esperados: as tentativas de fetch acima, barradas pela CSP.
  expect(errors.filter(e => !/example\.com|Content Security Policy|Failed to fetch/i.test(e))).toEqual([]);
  await app.close();
  fs.rmSync(userData, { recursive: true, force: true });
});
