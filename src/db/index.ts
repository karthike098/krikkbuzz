import { drizzle } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import * as schema from './schema.ts';

declare global {
  var _postgresPool: Pool | undefined;
}

export const createPool = () => {
  if (!global._postgresPool) {
    const databaseUrl = process.env['DATABASE_URL'];
    global._postgresPool = new Pool({
      ...(databaseUrl
        ? { connectionString: databaseUrl }
        : {
            host: process.env['SQL_HOST'],
            user: process.env['SQL_USER'],
            password: process.env['SQL_PASSWORD'],
            database: process.env['SQL_DB_NAME'],
          }),
      max: 5,
      idleTimeoutMillis: 15000,
      connectionTimeoutMillis: 15000,
      allowExitOnIdle: true,
    });

    global._postgresPool.on('error', (err) => {
      const message = err instanceof Error ? err.message : String(err);
      const code =
        err && typeof err === 'object' && 'code' in err
          ? String((err as { code?: unknown }).code ?? '')
          : '';

      // Cloud SQL Auth Proxy and scale-to-zero instances routinely close idle sockets.
      // pg.Pool automatically replaces discarded idle clients on the next query.
      if (
        code === 'ECONNRESET' ||
        code === '57P01' ||
        message.includes('Connection terminated unexpectedly')
      ) {
        console.warn(`SQL pool recycled an idle connection (${code || 'closed'}).`);
        return;
      }

      console.error('SQL pool error:', code || message);
    });
  }
  return global._postgresPool;
};

const pool = createPool();
export const db = drizzle(pool, { schema });
