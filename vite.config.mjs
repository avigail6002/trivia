import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// בפיתוח: Vite רץ על פורט 5173 ומעביר את קריאות ה-API לשרת Node בפורט 3000
// ביום האירוע: npm run build בונה לתיקייה client/dist, והשרת מגיש אותה בעצמו
export default defineConfig({
  root: 'client',
  plugins: [react()],
  server: {
    port: 5173,
    proxy: {
      '/api': 'http://localhost:3000',
      '/yemot': 'http://localhost:3000',
      '/avatars': 'http://localhost:3000',
      '/media': 'http://localhost:3000',
      '/brand-assets': 'http://localhost:3000',
      '/socket.io': { target: 'http://localhost:3000', ws: true },
    },
  },
  build: { outDir: 'dist', emptyOutDir: true },
});
