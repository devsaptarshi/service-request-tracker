// Imported FIRST by the e2e spec: points the app at the throwaway e2e database
// and an isolated Redis DB (15). Never touches the dev database.
process.env.NODE_ENV = 'test';
process.env.DATABASE_URL ??=
  'postgresql://tracker:tracker_dev@127.0.0.1:5432/service_request_tracker_e2e';
process.env.REDIS_URL ??= 'redis://:tracker_redis_dev@127.0.0.1:6379/15';
process.env.JWT_SECRET = 'e2e-only-secret-that-is-long-enough-0123456789abcdef';
process.env.THROTTLE_LIMIT = '10000';
process.env.CORS_ORIGIN = 'http://localhost:5173';
