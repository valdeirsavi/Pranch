import { defineConfig } from 'vite';
import { viteSingleFile } from 'vite-plugin-singlefile';
import { createRequire } from 'node:module';

const { CSP } = createRequire(import.meta.url)('./electron/csp.cjs');

// A política de segurança (CSP) fica em electron/csp.cjs, compartilhada com o app de desktop.

const cspPlugin = {
  name: 'pranch-csp',
  apply: 'build',
  transformIndexHtml(html) {
    return html.replace('<meta charset="utf-8">', `<meta charset="utf-8">\n<meta http-equiv="Content-Security-Policy" content="${CSP}">`);
  },
};

export default defineConfig(({ mode }) => {
  // "artifact": um único HTML com tudo embutido, para publicar como página.
  const single = mode === 'artifact';
  return {
    root: 'src',
    base: './',
    publicDir: 'public',
    plugins: single ? [viteSingleFile()] : [cspPlugin],
    build: {
      outDir: single ? '../dist-artifact' : '../dist',
      emptyOutDir: true,
      target: 'es2022',
      assetsInlineLimit: single ? 100_000_000 : 4096,
      sourcemap: false,
    },
    server: { port: 5173, strictPort: false },
    preview: { port: 4173, strictPort: true },
  };
});
