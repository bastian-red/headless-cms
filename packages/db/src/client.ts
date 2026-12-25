/**
 * How a Prisma client is made, in one place.
 *
 * Callers ask this package for a client rather than importing `./generated`
 * themselves, so the connection and the log configuration are one decision, not
 * one per app.
 */
import { PrismaPg } from '@prisma/adapter-pg';

import { Prisma, PrismaClient } from './generated/client';

export type { PrismaClient };

/**
 * Prisma's tagged-template helpers and types, re-exported so a caller never
 * reaches into `./generated` for them.
 */
export { Prisma };

export interface ClientOptions {
  /** Overrides `DATABASE_URL`, so a caller that already validated its config passes it in. */
  readonly url?: string;
  /** Query logging. Off by default. */
  readonly logQueries?: boolean;
}

/** How long a query waits for a free connection, or for Postgres to answer at all. */
const CONNECTION_TIMEOUT_MS = 10_000;

/**
 * The `pg` driver ignores `schema` and `connection_limit` in the URL, which
 * Prisma's own engine used to read, and waits for a connection forever by default.
 *
 * The session is pinned to UTC because the adapter sends instants without an
 * offset and drops the offset from the ones it reads. On a server whose TimeZone
 * is not UTC a scheduled post would go out hours early or late: the publisher
 * compares `scheduled_for` with the database's own `now()`.
 */
export function driverSettings(url: string) {
  const params = new URL(url).searchParams;
  const limit = Number(params.get('connection_limit'));
  return {
    pool: {
      connectionString: url,
      connectionTimeoutMillis: CONNECTION_TIMEOUT_MS,
      options: '-c TimeZone=UTC',
      ...(limit > 0 && { max: limit }),
    },
    schema: params.get('schema') ?? undefined,
  };
}

export function createPrismaClient(options: ClientOptions = {}): PrismaClient {
  const url = options.url ?? process.env.DATABASE_URL;
  if (!url) throw new Error('DATABASE_URL is not set');
  const { pool, schema } = driverSettings(url);
  return new PrismaClient({
    adapter: new PrismaPg(pool, { schema }),
    log: options.logQueries === true ? ['query', 'warn', 'error'] : ['warn', 'error'],
  });
}

/**
 * Prove Postgres answers, or throw a sentence that says why. `$connect()` is not
 * enough: with the `pg` driver it opens nothing and succeeds without a database.
 */
export async function pingDatabase(prisma: Pick<PrismaClient, '$queryRaw'>): Promise<void> {
  try {
    await prisma.$queryRaw`SELECT 1`;
  } catch (error) {
    const { code, meta } = error as {
      code?: string;
      meta?: { driverAdapterError?: { cause?: { originalMessage?: string; kind?: string } } };
    };
    const cause = meta?.driverAdapterError?.cause;
    throw new Error(
      `Cannot reach Postgres: ${cause?.originalMessage ?? cause?.kind ?? code ?? String(error)}`,
      { cause: error },
    );
  }
}
