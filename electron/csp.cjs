/**
 * Política de segurança de conteúdo (CSP), compartilhada entre a compilação web
 * (vite.config.js, como meta tag) e o app de desktop (electron/main.cjs, como cabeçalho).
 *
 * O app não acessa a rede: tudo vem do próprio pacote, e imagens ficam em blob:.
 * 'unsafe-inline' em style-src é necessário porque a interface posiciona itens
 * com atributos de estilo; scripts inline continuam proibidos.
 */
const CSP = [
  "default-src 'none'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' blob:",
  "font-src 'self'",
  "connect-src 'none'",
  "media-src 'self' blob:",
  "worker-src 'none'",
  "frame-src 'none'",
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'none'",
].join('; ');

module.exports = { CSP };
