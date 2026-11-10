import { defineConfig } from 'vite';
import { viteSingleFile } from 'vite-plugin-singlefile';

/**
 * Política de segurança de conteúdo (CSP) da versão compilada.
 * O app não acessa a rede: tudo vem do próprio pacote, e imagens ficam em blob:.
 * 'unsafe-inline' em style-src é necessário porque a interface posiciona itens
 * com atributos de estilo; scripts inline continuam proibidos.
 */
const CSP = [
  "default-src 'none'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' blob: data:",
  "font-src 'self' data:",
  "connect-src 'none'",
  "media-src 'self' blob:",
  "worker-src 'none'",
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'none'",
].join('; ');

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
