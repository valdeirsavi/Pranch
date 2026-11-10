import { defineConfig } from '@playwright/test';

// Teste do app de desktop (Electron). Requer `npm run build` antes.
export default defineConfig({
  testDir: 'tests/desktop',
  timeout: 60_000,
  reporter: 'list',
});
