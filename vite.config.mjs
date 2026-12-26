import { AsyncLocalStorage } from 'node:async_hooks';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// בפיתוח: Vite רץ על פורט 5173 ומעביר את קריאות ה-API לשרת Node בפורט 3000
// ביום האירוע: npm run build בונה לתיקייה client/dist, והשרת מגיש אותה בעצמו
const API = 'http://localhost:3000';

// בפיתוח: אותם נתוני פתיחה שהשרת מכניס ל-index.html בייצור (services/boot.js) – כדי שגם כאן הדף ייפתח בלי הבהוב.
// מצב הכניסה תלוי בעוגייה של הדפדפן: היא נשמרת לכל בקשה (AsyncLocalStorage) ונשלחת הלאה לשרת.
// שרת ה-Node לא רץ? הדף פשוט טוען את הנתונים בעצמו
const requestCookie = new AsyncLocalStorage();

function bootData() {
  return {
    name: 'boot-data',
    apply: 'serve',
    configureServer(server) {
      server.middlewares.use((req, res, next) => requestCookie.run(req.headers.cookie || '', next));
    },
    async transformIndexHtml(html, ctx) {
      try {
        const page = new URL(ctx.originalUrl || '/', API).pathname;
        const r = await fetch(`${API}/api/boot?path=${encodeURIComponent(page)}`, { headers: { cookie: requestCookie.getStore() || '' } });
        if (!r.ok) return html;
        const json = JSON.stringify(await r.json()).replace(/</g, '\\u003c');
        return html.replace('</head>', () => `  <script type="application/json" id="boot-data">${json}</script>\n</head>`);
      } catch {
        return html;
      }
    },
  };
}

export default defineConfig({
  root: 'client',
  plugins: [react(), bootData()],
  server: {
    port: 5173,
    proxy: {
      '/api': 'http://localhost:3000',
      '/yemot': 'http://localhost:3000',
      '/avatars': 'http://localhost:3000',
      '/media': 'http://localhost:3000',
      '/brand-assets': 'http://localhost:3000',
      '/sitemap.xml': 'http://localhost:3000',
      '/robots.txt': 'http://localhost:3000',
      '/llms.txt': 'http://localhost:3000',
      '/blog/rss.xml': 'http://localhost:3000',
      '/socket.io': { target: 'http://localhost:3000', ws: true },
    },
  },
  build: { outDir: 'dist', emptyOutDir: true },
});
