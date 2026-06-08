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
}

export default (): AppConfig => ({
  nodeEnv: process.env.NODE_ENV ?? 'development',
  port: parseInt(process.env.PORT ?? '3000', 10),
  // Default to local Mongo so dev works with zero setup; compose overrides this
  // to point at the `mongo` service host.
  mongoUri: process.env.MONGODB_URI ?? 'mongodb://localhost:27017/everfit',
});
