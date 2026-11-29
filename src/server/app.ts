import fs from 'node:fs';
import path from 'node:path';
import cors from 'cors';
import express, { type NextFunction, type Request, type Response } from 'express';
import rateLimit from 'express-rate-limit';
import helmet from 'helmet';
import { ZodError } from 'zod';
import { generateAiBriefing, generateAiChatReply } from './aiService.js';
import { getAirQuality, searchCities } from './airQualityService.js';
import {
  aiBriefingBodySchema,
  aiChatBodySchema,
  airQualityQuerySchema,
  citySearchQuerySchema,
} from './validators.js';

function getCorsOrigin(): cors.CorsOptions['origin'] {
  const raw = process.env.ALLOWED_ORIGIN?.trim();
  if (!raw) {
    return ['http://localhost:5173', 'http://127.0.0.1:5173'];
  }
  const origins = raw
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean);
  return origins.length > 0 ? origins : false;
}

/**
 * Create and configure the Express application without binding a network port.
 */
export function createApp(): express.Express {
  const app = express();

  app.disable('x-powered-by');
  app.set('trust proxy', 1);

  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'self'"],
          scriptSrc: ["'self'"],
          styleSrc: ["'self'", "'unsafe-inline'"],
          imgSrc: ["'self'", 'data:'],
          connectSrc: ["'self'"],
          fontSrc: ["'self'"],
          objectSrc: ["'none'"],
          frameAncestors: ["'none'"],
          baseUri: ["'self'"],
          formAction: ["'self'"],
        },
      },
      frameguard: { action: 'deny' },
      crossOriginEmbedderPolicy: false,
    })
  );

  app.use((_req: Request, res: Response, next: NextFunction) => {
    res.setHeader(
      'Permissions-Policy',
      'geolocation=(), microphone=(), camera=(), payment=(), usb=()'
    );
    next();
  });

  app.use(
    cors({
      origin: getCorsOrigin(),
      methods: ['GET', 'POST', 'OPTIONS'],
      allowedHeaders: ['Content-Type'],
    })
  );

  app.use(express.json({ limit: '64kb' }));

  const generalApiLimiter = rateLimit({
    windowMs: 60 * 1000,
    max: 120,
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: 'Too many requests, please try again shortly.' },
  });

  const aiApiLimiter = rateLimit({
    windowMs: 60 * 1000,
    max: 30,
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: 'AI rate limit reached, please wait a moment.' },
  });

  app.use('/api', generalApiLimiter);
  app.use('/api/ai', aiApiLimiter);

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({
      status: 'ok',
      service: 'urban-air-quality-assistant',
      timestamp: new Date().toISOString(),
    });
  });

  app.get('/api/cities/search', async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { q } = citySearchQuerySchema.parse(req.query);
      const cities = await searchCities(q);
      res.json({ cities });
    } catch (error) {
      next(error);
    }
  });

  app.get('/api/air-quality', async (req: Request, res: Response, next: NextFunction) => {
    try {
      const query = airQualityQuerySchema.parse(req.query);
      const report = await getAirQuality({
        id: `${query.lat.toFixed(3)},${query.lon.toFixed(3)}`,
        name: query.name ?? `Location (${query.lat.toFixed(2)}, ${query.lon.toFixed(2)})`,
        country: query.country ?? 'Unknown',
        admin1: query.admin1,
        latitude: query.lat,
        longitude: query.lon,
        timezone: query.timezone,
      });
      res.json(report);
    } catch (error) {
      next(error);
    }
  });

  app.post('/api/ai/briefing', async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { profile, report } = aiBriefingBodySchema.parse(req.body);
      const briefing = await generateAiBriefing(profile, report);
      res.json(briefing);
    } catch (error) {
      next(error);
    }
  });

  app.post('/api/ai/chat', async (req: Request, res: Response, next: NextFunction) => {
    try {
      const parsed = aiChatBodySchema.parse(req.body);
      const reply = await generateAiChatReply(parsed);
      res.json(reply);
    } catch (error) {
      next(error);
    }
  });

  app.use('/api/*', (_req: Request, res: Response) => {
    res.status(404).json({ error: 'API endpoint not found' });
  });

  if (process.env.NODE_ENV === 'production') {
    const clientDistDir = path.resolve(process.cwd(), 'dist', 'client');
    const indexHtmlPath = path.join(clientDistDir, 'index.html');
    if (fs.existsSync(indexHtmlPath)) {
      app.use(express.static(clientDistDir));
      app.get('*', (_req: Request, res: Response) => {
        res.sendFile(indexHtmlPath);
      });
    }
  }

  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    if (err instanceof ZodError) {
      res.status(400).json({
        error: 'Validation error',
        issues: err.issues.map((issue) => ({
          path: issue.path.join('.'),
          message: issue.message,
        })),
      });
      return;
    }

    if (err instanceof SyntaxError && 'status' in err) {
      res.status(400).json({ error: 'Malformed JSON request body' });
      return;
    }

    if (
      typeof err === 'object' &&
      err !== null &&
      'type' in err &&
      (err as { type?: string }).type === 'entity.too.large'
    ) {
      res.status(413).json({ error: 'Request payload too large' });
      return;
    }

    res.status(500).json({ error: 'Internal server error' });
  });

  return app;
}
