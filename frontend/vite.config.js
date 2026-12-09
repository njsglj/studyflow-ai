import { fileURLToPath } from 'node:url';
import { defineConfig, searchForWorkspaceRoot } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig(({ mode }) => ({
  plugins: [react()],
  base: '/',
  server: mode === 'staging' ? {
    fs: {
      allow: [
        searchForWorkspaceRoot(process.cwd()),
        fileURLToPath(new URL('../backend/src/courseAnswer.js', import.meta.url)),
        fileURLToPath(new URL('../backend/src/adminOverview.js', import.meta.url))
      ]
    }
  } : undefined
}));
