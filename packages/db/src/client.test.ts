import { describe, expect, it } from 'vitest';

import { createPrismaClient, driverSettings, pingDatabase } from './client';

describe('driverSettings', () => {
  it('passes on what the pg driver ignores in the URL', () => {
    const { pool, schema } = driverSettings(
      'postgresql://u:p@localhost:5444/cms?schema=other&connection_limit=3',
    );
    expect(schema).toBe('other');
    expect(pool.max).toBe(3);
  });

  it('gives up on a connection instead of waiting forever', () => {
    const { pool, schema } = driverSettings('postgresql://u:p@localhost:5444/cms');
    expect(pool.connectionTimeoutMillis).toBeGreaterThan(0);
    expect(pool).not.toHaveProperty('max');
    expect(schema).toBeUndefined();
  });
});

describe('pingDatabase', () => {
  it('says why Postgres did not answer', async () => {
    const prisma = createPrismaClient({ url: 'postgresql://nobody@127.0.0.1:1/none' });
    await expect(pingDatabase(prisma)).rejects.toThrow(
      'Cannot reach Postgres: DatabaseNotReachable',
    );
  });
});
