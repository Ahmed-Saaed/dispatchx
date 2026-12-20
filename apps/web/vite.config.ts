import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

/**
 * Why: Dispatcher and operations manager surfaces are login walled and need no SSR,
 * so a fast Vite SPA shares React, Redux Toolkit, and @dispatchx/contracts cleanly (Spec 0001).
 */
export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
  },
});
