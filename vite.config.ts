import { defineConfig } from 'vite';

/**
 * The page may only talk to its own address. The name finder is part of the page's own
 * script (a blob worker), so it is bound by the same rule on every host.
 */
const CSP =
  "default-src 'none'; script-src 'self' 'wasm-unsafe-eval'; worker-src 'self' blob:; connect-src 'self'; " +
  "style-src 'self' 'unsafe-inline'; font-src 'self' data:; img-src 'self' data:; base-uri 'none'; form-action 'none'";

export default defineConfig({
  base: './',
  worker: { format: 'es' },
  build: { target: 'es2022', assetsInlineLimit: 0 },
  plugins: [{
    name: 'csp',
    apply: 'build',
    transformIndexHtml: (html) => html.replace('<meta charset="utf-8" />', '<meta charset="utf-8" />\n<meta http-equiv="Content-Security-Policy" content="' + CSP + '" />'),
  }],
});
