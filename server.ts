import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import path from 'path';
import { createServer as createViteServer } from 'vite';

import authRoutes from './server/routes/auth';
import propertiesRoutes from './server/routes/properties';
import favoritesRoutes from './server/routes/favorites';
import conversationsRoutes from './server/routes/conversations';
import inquiriesRoutes from './server/routes/inquiries';
import reportsRoutes from './server/routes/reports';
import adminRoutes from './server/routes/admin';
import statsRoutes from './server/routes/stats';
import notificationsRoutes from './server/routes/notifications';
import mediaRoutes from './server/routes/media';
import chatRoutes from './server/routes/chat';
import { db, UPLOAD_NAME } from './server/db/database';

async function startServer() {
  await db.init();

  const app = express();
  const PORT = Number(process.env.PORT) || 5000;

  // Trust the first proxy hop (Render/Vercel) so req.ip reflects the real client
  app.set('trust proxy', 1);

  // Middleware
  const allowedOrigins = [
    'http://localhost:3000',
    'http://localhost:5173',
    `http://localhost:${PORT}`,
    'https://rent-hub-psi.vercel.app',
    process.env.FRONTEND_URL,
  ].filter((origin): origin is string => Boolean(origin));

  app.use(
    '/api',
    cors({
      origin: (origin, callback) => {
        if (!origin || allowedOrigins.includes(origin)) {
          callback(null, true);
        } else {
          callback(null, false);
        }
      },
      credentials: true,
    })
  );
  app.use(express.json({ limit: '15mb' }));
  app.use(express.urlencoded({ extended: true, limit: '15mb' }));

  // Uploaded photos. A name is never reused, so browsers may keep them for good.
  app.get('/uploads/:name', async (req, res, next) => {
    try {
      const upload = UPLOAD_NAME.test(req.params.name) ? await db.getUpload(req.params.name) : null;
      if (!upload) return next();
      res.set({
        'Content-Type': upload.mimeType,
        'X-Content-Type-Options': 'nosniff',
        'Cache-Control': 'public, max-age=31536000, immutable'
      });
      return res.send(upload.data);
    } catch (error) {
      return next(error);
    }
  });
  app.use('/uploads', (_req, res) => {
    res.status(404).json({ error: 'Image not found.' });
  });

  // Health check API with database diagnostic details
  app.get('/api/health', async (_req, res) => {
    let dbStatus;
    try {
      dbStatus = await db.getDatabaseStatus();
    } catch (error) {
      console.error('Health check: database unreachable:', error);
      return res.status(503).json({ status: 'error', error: 'Database unreachable.' });
    }
    res.json({
      status: 'ok',
      service: 'RentHub Full-Stack Server',
      environment: process.env.NODE_ENV || 'development',
      timestamp: new Date().toISOString(),
      database: {
        engine: dbStatus.engine,
        status: dbStatus.status,
        isPostgres: dbStatus.isPostgres,
        totalRecords: dbStatus.totalRecords,
        tablesCount: dbStatus.tables.length
      }
    });
  });

  // REST API Routes
  app.use('/api/auth', authRoutes);
  app.use('/api/properties', propertiesRoutes);
  app.use('/api/favorites', favoritesRoutes);
  app.use('/api/conversations', conversationsRoutes);
  app.use('/api/inquiries', inquiriesRoutes);
  app.use('/api/reports', reportsRoutes);
  app.use('/api/admin', adminRoutes);
  app.use('/api/stats', statsRoutes);
  app.use('/api/notifications', notificationsRoutes);
  app.use('/api/media', mediaRoutes);
  app.use('/api/chat', chatRoutes);

  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'Not found.' });
  });

  // Global Error Handler for API
  app.use((err: any, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
    // Raised while reading the request, before any route runs.
    if (err?.type === 'entity.too.large') return res.status(413).json({ error: 'The request is too large.' });
    if (err?.type === 'entity.parse.failed') return res.status(400).json({ error: 'The request is not valid JSON.' });
    console.error('Unhandled server error:', err);
    res.status(500).json({ error: 'An internal server error occurred.' });
  });

  // Vite middleware for development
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
    console.log(`RentHub Server is running at http://0.0.0.0:${PORT}`);
  });
}

startServer().catch(err => {
  console.error('Failed to start RentHub:', err);
  process.exit(1);
});
