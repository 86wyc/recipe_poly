import { Hono } from 'hono';
import { cors } from 'hono/cors';
import { recipesRouter, recommendationRouter } from './routes/recipes';

const app = new Hono();

const allowedOrigins = process.env.ALLOWED_ORIGINS
  ? process.env.ALLOWED_ORIGINS.split(',').map((o) => o.trim())
  : ['http://localhost:3001', 'http://localhost:3000'];

app.use(
  '*',
  cors({
    origin: (origin) => (allowedOrigins.includes(origin) ? origin : undefined),
    credentials: true,
    exposeHeaders: ['Server-Timing'],
  }),
);

// Health checks
app.get('/', (c) => c.json({ status: 'ok', engine: 'Hono Serverless' }));
app.get('/api', (c) => c.json({ status: 'ok', engine: 'Hono Serverless' }));

// API sub-router
const api = new Hono();

api.get('/', (c) => c.json({ status: 'ok', engine: 'Hono Serverless' }));
api.get('/health', (c) => c.json({ status: 'ok', engine: 'Hono Serverless' }));

api.route('/recipes', recipesRouter);
api.route('/', recommendationRouter);

app.route('/api', api);
app.route('/', api);

// Debug endpoint: dev only. In production it returns 404 so the DB host and
// pooler mode are not exposed publicly.
app.get('/api/debug-env', (c) => {
  if (process.env.NODE_ENV === 'production') {
    return c.json(
      { success: false, error: { message: 'Route not found: GET /api/debug-env' } },
      404,
    );
  }
  const url = process.env.DATABASE_URL;
  if (!url) return c.json({ hasDatabaseUrl: false });
  const host = new URL(url).host;
  return c.json({
    hasDatabaseUrl: true,
    host,
    isSessionPooler: host.includes('pooler.supabase.com:5432'),
  });
});

// Temporary detailed error handler to expose underlying database errors
app.onError((err, c) => {
  console.error('SERVER ERROR:', err);
  return c.json(
    {
      success: false,
      error: {
        message: err.message || 'Internal Server Error',
        cause: (err as any).cause?.message || (err as any).cause || undefined,
        stack: process.env.NODE_ENV === 'production' ? err.stack : undefined,
      },
    },
    500,
  );
});;

app.notFound((c) => {
  return c.json(
    {
      success: false,
      error: { message: `Route not found: ${c.req.method} ${c.req.path}` },
    },
    404,
  );
});

export default app;
