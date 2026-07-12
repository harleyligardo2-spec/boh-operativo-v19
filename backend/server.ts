import express from 'express';
import path from 'path';
import { createServer as createViteServer } from 'vite';
import { getDB } from './config/database.js';
import { corsMiddleware } from './middleware/cors.js';
import routes from './routes/index.js';

async function startServer() {
  const app = express();
  const PORT = 3000;

  getDB();

  app.use(express.json({ limit: '10mb' }));
  app.use(express.urlencoded({ extended: true, limit: '10mb' }));
  app.use(corsMiddleware);
  app.use(routes);

  // Vite dev middleware vs Production static bundle
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server running at http://0.0.0.0:${PORT}`);
  });
}

startServer();
