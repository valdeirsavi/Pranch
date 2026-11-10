import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import { openApp } from './helpers.js';

async function download(page, fmt) {
  if (!(await page.locator('#xmenu.open').count())) await page.locator('#btn-save').click();
  const [dl] = await Promise.all([page.waitForEvent('download'), page.locator(`#xmenu [data-fmt="${fmt}"]`).click()]);
  return dl;
}

test('baixa PNG, JPEG e PDF válidos', async ({ page }) => {
  await openApp(page);
  const magic = { png: [0x89, 0x50, 0x4e, 0x47], jpg: [0xff, 0xd8, 0xff], pdf: [0x25, 0x50, 0x44, 0x46] };
  for (const fmt of ['png', 'jpg', 'pdf']) {
    const dl = await download(page, fmt);
    expect(dl.suggestedFilename()).toBe(`prancha-de-exemplo.${fmt}`);
    const bytes = fs.readFileSync(await dl.path());
    expect([...bytes.subarray(0, magic[fmt].length)]).toEqual(magic[fmt]);
    expect(bytes.length).toBeGreaterThan(10_000);
  }
});

test('salva e reabre o arquivo editável (.json)', async ({ page }) => {
  await openApp(page);
  const dl = await download(page, 'json');
  const file = await dl.path();
  const data = JSON.parse(fs.readFileSync(file, 'utf8'));
  expect(data.app).toBe('pranch');
  expect(data.board.items).toHaveLength(6);
  await page.locator('#pick-file').setInputFiles(file);
  await expect(page.locator('#toast')).toContainText('aberta');
  await expect(page.locator('.item')).toHaveCount(6);
  await expect(page.locator('#links g[data-link]')).toHaveCount(3);
});

test('arquivo malicioso é limpo antes de abrir', async ({ page }) => {
  const errors = await openApp(page);
  const evil = {
    app: 'pranch', version: 1,
    board: {
      name: '<img src=x onerror=alert(1)>',
      items: [
        { id: 'a1', type: 'text', text: '<b>texto</b>', x: 1e99, y: 'zz', w: 200, z: 1, align: '"><img src=x onerror=alert(2)>', fill: 'azul" onclick="x', size: 'g' },
        { id: 'a2', type: 'image', blob: 'b1', x: 0, y: 0, w: 200, ratio: 1, z: 2 },
        { id: 'a3', type: 'script', x: 0, y: 0 },
      ],
      links: [{ id: 'l1', from: 'a1', to: 'nao-existe', label: 'x'.repeat(5000) }],
    },
    blobs: { b1: 'data:text/html;base64,PHNjcmlwdD5hbGVydCgzKTwvc2NyaXB0Pg==' },
  };
  await page.locator('#pick-file').setInputFiles({ name: 'evil.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(evil)) });
  await expect(page.locator('#toast')).toContainText('ignoradas');
  // Só o texto sobrevive: a imagem não era imagem, o tipo "script" não existe, a ligação apontava para o nada.
  await expect(page.locator('.item')).toHaveCount(1);
  await expect(page.locator('#links g[data-link]')).toHaveCount(0);
  const t = page.locator('.item.text');
  await expect(t).toHaveText('<b>texto</b>');                 // aparece como texto, não como HTML
  await expect(t).toHaveClass(/a-left/);                       // alinhamento inválido virou o padrão
  await expect(t).toHaveClass(/f-none/);
  await expect(page.locator('img[src="x"]')).toHaveCount(0);
  await expect(page.locator('#board-name')).toHaveValue('<img src=x onerror=alert(1)>');
  await t.click();                                               // barra de contexto renderiza sem injeção
  await expect(page.locator('#ctx img')).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('recusa imagem que não é imagem', async ({ page }) => {
  await openApp(page);
  await page.locator('#pick-image').setInputFiles({ name: 'falsa.png', mimeType: 'text/html', buffer: Buffer.from('<script>alert(1)</script>') });
  await expect(page.locator('#toast')).toContainText('aceita imagens');
  await expect(page.locator('.item')).toHaveCount(6);
});
