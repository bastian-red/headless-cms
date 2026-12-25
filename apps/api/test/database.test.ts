/**
 * What the `pg` driver under Prisma does differently from Prisma's own engine, and
 * nothing else in this lane would notice.
 */
import { spawnSync } from 'node:child_process';
import { join } from 'node:path';

import { createPrismaClient } from '@cms/db';
import { Client } from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { DATABASE_URL } from './support';

describe('boot without a database', () => {
  it('exits and says why', () => {
    const result = spawnSync('node', [join(__dirname, '../dist/main.js')], {
      env: {
        ...process.env,
        PORT: '4999',
        DATABASE_URL: 'postgresql://nobody@127.0.0.1:1/none',
      },
      encoding: 'utf8',
      timeout: 25_000,
    });

    expect(result.status).toBe(1);
    expect(result.stderr).toContain('Cannot reach Postgres: DatabaseNotReachable');
  });
});

describe('a server whose TimeZone is not UTC', () => {
  const name = new URL(DATABASE_URL).pathname.slice(1);
  const admin = new Client({ connectionString: DATABASE_URL });

  beforeAll(async () => {
    await admin.connect();
    await admin.query(`ALTER DATABASE "${name}" SET timezone = 'America/Santiago'`);
  });
  afterAll(async () => {
    await admin.query(`ALTER DATABASE "${name}" RESET timezone`);
    await admin.end();
  });

  it('stores and reads the same instant as every other client', async () => {
    // The publisher compares scheduled_for with now() in SQL, so an instant that is
    // only right when read back through Prisma publishes hours early or late.
    const db = createPrismaClient({ url: DATABASE_URL });
    const createdAt = new Date('2027-06-01T10:20:30.456Z');
    const { id } = await db.user.create({
      data: { email: 'timezone@cms.test', name: 'timezone', passwordHash: 'x', createdAt },
    });
    try {
      const stored = await admin.query<{ epoch: string }>(
        'SELECT (extract(epoch FROM created_at) * 1000)::bigint AS epoch FROM users WHERE id = $1',
        [id],
      );
      expect(Number(stored.rows[0]?.epoch)).toBe(createdAt.getTime());

      const [raw] = await db.$queryRaw<{ created_at: Date; found: boolean }[]>`
        SELECT created_at, created_at = ${createdAt} AS found FROM users WHERE id = ${id}`;
      expect(raw).toEqual({ created_at: createdAt, found: true });
    } finally {
      await db.user.delete({ where: { id } });
      await db.$disconnect();
    }
  });
});
