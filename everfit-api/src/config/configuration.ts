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
  // mongoUri: string;  // TODO Phase 2 — wired with @nestjs/mongoose
}

export default (): AppConfig => ({
  nodeEnv: process.env.NODE_ENV ?? 'development',
  port: parseInt(process.env.PORT ?? '3000', 10),
});
