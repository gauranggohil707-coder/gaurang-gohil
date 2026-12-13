import express from 'express';
import { requireAuth } from './auth/middleware';
import copilotRoutes from './routes/copilot';
import dashboardRoutes from './routes/dashboard';
import datasetRoutes from './routes/datasets';
import reminderRoutes from './routes/reminders';
import reportRoutes from './routes/reports';

export function createBackendApp() {
  const app = express();
  app.set('trust proxy', 1);

  app.use(express.json({ limit: '4mb' }));
  app.use(express.urlencoded({ extended: true }));

  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok', service: 'SME-Financial-Intelligence' });
  });

  // All API endpoints require verified Google Firebase ID token or explicit isolated demo workspace header
  app.use('/api/datasets', requireAuth, datasetRoutes);
  app.use('/api', requireAuth, dashboardRoutes);
  app.use('/api/reminders', requireAuth, reminderRoutes);
  app.use('/api/copilot', requireAuth, copilotRoutes);
  app.use('/api/reports', requireAuth, reportRoutes);

  // Express error handler (e.g., multer file validation)
  app.use(
    (
      err: unknown,
      _req: express.Request,
      res: express.Response,
      _next: express.NextFunction
    ) => {
      const message = err instanceof Error ? err.message : 'Internal server error';
      res.status(400).json({ error: message });
    }
  );

  return app;
}
