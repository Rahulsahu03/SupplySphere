import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';
import rateLimit from 'express-rate-limit';
import swaggerUi from 'swagger-ui-express';
import fs from 'fs';
import path from 'path';
import YAML from 'yaml';

import { env } from './config/env';
import { prisma } from './lib/prisma';
import { requestIdMiddleware } from './middleware/requestId';
import { errorHandler } from './middleware/errorHandler';

import authRoutes from './routes/auth';
import userRoutes from './routes/users';
import supplierRoutes from './routes/suppliers';
import poRoutes from './routes/purchaseOrders';
import grRoutes from './routes/goodsReceipts';
import warehouseRoutes from './routes/warehouses';
import itemRoutes from './routes/items';
import inventoryRoutes from './routes/inventory';
import stockLedgerRoutes from './routes/stockLedger';
import bomRoutes from './routes/boms';
import workOrderRoutes from './routes/workOrders';
import batchRoutes from './routes/batches';
import qualityRoutes from './routes/quality';
import dispatchRoutes from './routes/dispatch';
import analyticsRoutes from './routes/analytics';
import auditRoutes from './routes/audit';
import notificationRoutes from './routes/notifications';
import integrationRoutes from './routes/integrations';

export function createApp() {
  const app = express();
  app.set('trust proxy', 1);

  app.use(helmet());
  app.use(cors({ origin: env.CORS_ORIGIN, credentials: true }));
  app.use(express.json({ limit: '2mb' }));
  app.use(cookieParser());
  app.use(requestIdMiddleware);

  const limiter = rateLimit({
    windowMs: 60 * 1000,
    max: 300,
    standardHeaders: true,
    legacyHeaders: false,
    validate: { xForwardedForHeader: false },
  });
  app.use('/api/', limiter);

  // Health & Readiness (also exposed under /api/v1/* for reverse proxies / Vercel)
  app.get(['/health', '/api/v1/health'], (_req, res) => {
    res.json({ status: 'ok', service: 'supplysphere-api', timestamp: new Date().toISOString() });
  });

  app.get(['/ready', '/api/v1/ready'], async (_req, res) => {
    try {
      await prisma.$queryRaw`SELECT 1`;
      const userCount = await prisma.user.count();
      res.json({ status: 'ready', database: 'connected', seededUsers: userCount });
    } catch (err) {
      const code = (err as { code?: string })?.code || 'DB_ERROR';
      res.status(503).json({ status: 'not_ready', database: 'disconnected', code });
    }
  });

  // Swagger / OpenAPI Docs
  try {
    const openapiPath = path.resolve(process.cwd(), '../../docs/api/openapi.yaml');
    const fallbackPath = path.resolve(process.cwd(), 'docs/api/openapi.yaml');
    const specFile = fs.existsSync(openapiPath) ? openapiPath : fallbackPath;
    if (fs.existsSync(specFile)) {
      const spec = YAML.parse(fs.readFileSync(specFile, 'utf8'));
      app.use('/api/docs', swaggerUi.serve, swaggerUi.setup(spec));
    }
  } catch {
    // OpenAPI file optional during early bootstrap
  }

  // Versioned REST API
  app.use('/api/v1/auth', authRoutes);
  app.use('/api/v1/users', userRoutes);
  app.use('/api/v1/suppliers', supplierRoutes);
  app.use('/api/v1/purchase-orders', poRoutes);
  app.use('/api/v1/goods-receipts', grRoutes);
  app.use('/api/v1/warehouses', warehouseRoutes);
  app.use('/api/v1/items', itemRoutes);
  app.use('/api/v1/inventory', inventoryRoutes);
  app.use('/api/v1/stock-ledger', stockLedgerRoutes);
  app.use('/api/v1/boms', bomRoutes);
  app.use('/api/v1/work-orders', workOrderRoutes);
  app.use('/api/v1/batches', batchRoutes);
  app.use('/api/v1/quality', qualityRoutes);
  app.use('/api/v1/dispatch', dispatchRoutes);
  app.use('/api/v1/analytics', analyticsRoutes);
  app.use('/api/v1/audit', auditRoutes);
  app.use('/api/v1/notifications', notificationRoutes);
  app.use('/api/v1/integrations', integrationRoutes);

  app.use(errorHandler);
  return app;
}

const app = createApp();
export default app;
