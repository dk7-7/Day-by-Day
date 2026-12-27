import 'dotenv/config';

export interface ApiConfig {
  port: number;
  nodeEnv: string;
  databaseUrl: string;
  googleClientIds: string[];
  jwtAccessSecret: string;
  jwtRefreshSecret: string;
  corsOrigin: string;
  allowDevAuthBypass: boolean;
}

export function loadConfig(overrides: Partial<ApiConfig> = {}): ApiConfig {
  const clientIds = [
    process.env.GOOGLE_CLIENT_ID,
    process.env.GOOGLE_ANDROID_CLIENT_ID,
  ].filter((v): v is string => Boolean(v && v.trim().length > 0));

  return {
    port: Number(process.env.PORT) || 3000,
    nodeEnv: process.env.NODE_ENV || 'development',
    databaseUrl:
      process.env.DATABASE_URL ||
      'postgresql://cadence:cadence_dev_password@localhost:5432/cadence',
    googleClientIds: clientIds,
    jwtAccessSecret:
      process.env.JWT_ACCESS_SECRET || 'dev-only-access-secret-change-in-production-32chars',
    jwtRefreshSecret:
      process.env.JWT_REFRESH_SECRET || 'dev-only-refresh-secret-change-in-production-32chars',
    corsOrigin: process.env.CORS_ORIGIN || '*',
    allowDevAuthBypass: process.env.ALLOW_DEV_AUTH_BYPASS === 'true',
    ...overrides,
  };
}
