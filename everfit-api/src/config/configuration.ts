/**
 * Typed application configuration, loaded once from environment variables.
 *
 * Keeping this in a single factory means the same image runs locally and in
 * Docker — only the env values differ. Feature-specific config (the unit
 * registry, the muscle-group map) lives in its own module so business logic
 * never reads `process.env` directly.
 */
export interface AppConfig {
  nodeEnv: string;
  port: number;
  mongoUri: string;
  redisHost: string;
  redisPort: number;
  // When true, writes enqueue an async PR-precompute job (BullMQ). Off under
  // test so the suite never needs Redis; the PR endpoint then falls back to live.
  queueEnabled: boolean;
}

export default (): AppConfig => {
  const nodeEnv = process.env.NODE_ENV ?? 'development';
  return {
    nodeEnv,
    port: parseInt(process.env.PORT ?? '3000', 10),
    // Default to local Mongo so dev works with zero setup; compose overrides this
    // to point at the `mongo` service host.
    mongoUri: process.env.MONGODB_URI ?? 'mongodb://localhost:27017/everfit',
    redisHost: process.env.REDIS_HOST ?? 'localhost',
    redisPort: parseInt(process.env.REDIS_PORT ?? '6379', 10),
    queueEnabled:
      process.env.QUEUE_ENABLED !== undefined
        ? process.env.QUEUE_ENABLED === 'true'
        : nodeEnv !== 'test',
  };
};
