import { defineConfig } from 'vite';

export default defineConfig({
  base: './',
  // the stamp at the foot of the lobby ("Stand 13.12. 16:40"): the time of this build (in `pnpm dev` the time the server started)
  define: { __BUILD_TIME__: JSON.stringify(new Date().toISOString()) },
  // the chat is the shared spiel-kit: never serve an old copy of it in development
  optimizeDeps: { exclude: ['spiel-kit'] },
  server: { watch: { ignored: ['!**/node_modules/spiel-kit/**'] } },
  // the game is one chunk (three.js is most of it); the lobby's 3D planets are a second one (src/ui/lobby3d.ts, loaded at boot)
  build: { target: 'es2022', chunkSizeWarningLimit: 950 },
});
