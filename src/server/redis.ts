// One Redis connection per server instance, shared by the job route handlers and reused across
// requests (and across hot reloads in development).
import { createClient, type RedisClientType } from 'redis';

const globalForRedis = globalThis as unknown as { kintagenRedis?: Promise<RedisClientType> };

export function getRedisClient(): Promise<RedisClientType> {
  if (!globalForRedis.kintagenRedis) {
    const client: RedisClientType = createClient({
      url: process.env.REDIS_URL,
      socket: {
        connectTimeout: 5000,
        // Retry a few times, then give up so requests fail with an error instead of hanging
        // (the default strategy retries forever, and connect() never settles).
        reconnectStrategy: (retries) =>
          retries >= 3 ? new Error('Redis is unreachable (check REDIS_URL).') : Math.min(200 * (retries + 1), 1000),
      },
    });
    // Without a listener a dropped connection would crash the process.
    client.on('error', (err) => console.error('Redis client error:', err?.message || err));
    // A client that gave up is closed for good: forget it so the next request connects again.
    client.on('end', () => {
      globalForRedis.kintagenRedis = undefined;
    });
    globalForRedis.kintagenRedis = client.connect().then(
      () => client,
      (err) => {
        // Let the next request try again instead of keeping a failed connection forever.
        globalForRedis.kintagenRedis = undefined;
        throw err;
      }
    );
  }
  return globalForRedis.kintagenRedis;
}
