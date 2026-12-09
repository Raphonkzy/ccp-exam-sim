// backend/src/app.js
import express from 'express';
import cookieParser from 'cookie-parser';
import cors from 'cors';
import { authMiddleware } from './middleware/auth.js';
import authRouter from './routes/auth.js';
import userRouter from './routes/user.js';
import visitorsRouter from './routes/visitors.js';
import { authLimiter, pingLimiter } from './middleware/rateLimit.js';

export const app = express();

// Behind Nginx: use X-Forwarded-For so rate limiting keys on the client IP
app.set('trust proxy', 1);

app.use(cors({
  origin: process.env.FRONTEND_URL || 'http://localhost:8080',
  credentials: true,
}));
app.use(express.json({ limit: '1mb' }));
app.use(cookieParser());
app.use(authMiddleware);   // attach req.user on every request

app.use('/api/auth', authLimiter, authRouter);
app.use('/api/user', userRouter);
app.use('/api/visitors/ping', pingLimiter);
app.use('/api/visitors', visitorsRouter);

// Health check
app.get('/api/health', (req, res) => res.json({ ok: true }));

// Global error handler (must be registered after all routes)
// eslint-disable-next-line no-unused-vars
app.use((err, req, res, next) => {
  console.error(err);
  if (res.headersSent) return next(err);
  const status = Number.isInteger(err?.status) && err.status >= 400 && err.status < 600 ? err.status : 500;
  res.status(status).json({ error: status === 500 ? 'Server error' : (err.message || 'Server error') });
});

export default app;
