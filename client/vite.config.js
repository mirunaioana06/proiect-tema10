import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// Proxy: browserul vorbește doar cu Vite (5173), iar Vite trimite /api către Express (3000).
// Astfel clientul și API-ul au aceeași origine și nu e nevoie de CORS.
export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    proxy: { '/api': 'http://localhost:3000' },
  },
});
