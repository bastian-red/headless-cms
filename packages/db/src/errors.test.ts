import { describe, expect, it } from 'vitest';

import {
  POST_HEAD_SAME_POST,
  POST_PUBLISHED_SAME_POST,
  POST_SLUG_UNIQUE,
  REVISION_IMMUTABLE,
  SLUG_REDIRECT_NOT_LIVE,
  UNIQUE_INDEXES,
  USER_EMAIL_UNIQUE,
} from './constraints';
import {
  isCheckViolation,
  isForeignKeyViolation,
  isNotFound,
  isUniqueViolation,
  violatedUniqueIndex,
} from './errors';

/**
 * The fields the predicates read, copied from real errors: each constraint was
 * broken against a real Postgres, through the typed client and through raw SQL.
 * Prisma's own code differs between the two; the Postgres error does not.
 */
const prismaError = (code: string, originalCode: string, originalMessage: string) => ({
  code,
  message: 'Invalid `prisma.post.create()` invocation',
  meta: { driverAdapterError: { cause: { originalCode, originalMessage } } },
});

const unique = (code: string, index: string) =>
  prismaError(code, '23505', `duplicate key value violates unique constraint "${index}"`);

const check = (code: string) =>
  prismaError(
    code,
    '23514',
    'new row for relation "posts" violates check constraint "posts_slug_format_check"',
  );

/** Raised by a trigger, so the name opens the message instead of sitting in quotes. */
const redirectTrigger = (code: string) =>
  prismaError(
    code,
    '23514',
    'slug_redirects_not_live: slug "a" is a live post; a redirect cannot shadow it',
  );

const foreignKey = (code: string) =>
  prismaError(
    code,
    '23503',
    `insert or update on table "posts" violates foreign key constraint "${POST_HEAD_SAME_POST}"`,
  );

/** The immutability trigger. Prisma files it under P2003, as if it were a foreign key. */
const immutable = (code: string) =>
  prismaError(
    code,
    '23001',
    'revisions_immutable: revision cmy2 is immutable; save a new revision instead',
  );

const NOT_FOUND = {
  code: 'P2025',
  message: 'An operation failed because it depends on one or more records that were required',
  meta: { modelName: 'Post', operation: 'an update' },
};

describe.each([
  ['the typed client', 'P2002', 'P2039', 'P2003'],
  ['raw SQL', 'P2010', 'P2010', 'P2010'],
])('an error from %s', (_from, uniqueCode, checkCode, foreignKeyCode) => {
  it.each(Object.values(UNIQUE_INDEXES))('names the unique index %s', (name) => {
    expect(isUniqueViolation(unique(uniqueCode, name))).toBe(true);
    expect(violatedUniqueIndex(unique(uniqueCode, name), name)).toBe(true);
  });

  it('does not match a different unique index', () => {
    const error = unique(uniqueCode, USER_EMAIL_UNIQUE);
    expect(violatedUniqueIndex(error, POST_SLUG_UNIQUE)).toBe(false);
    const longer = unique(uniqueCode, `${POST_SLUG_UNIQUE}2`);
    expect(violatedUniqueIndex(longer, POST_SLUG_UNIQUE)).toBe(false);
  });

  it('is a CHECK violation, and only the one it names', () => {
    expect(isCheckViolation(check(checkCode))).toBe(true);
    expect(isCheckViolation(check(checkCode), 'posts_slug_format_check')).toBe(true);
    expect(isCheckViolation(check(checkCode), SLUG_REDIRECT_NOT_LIVE)).toBe(false);
    expect(isUniqueViolation(check(checkCode))).toBe(false);
  });

  it('names the trigger that keeps a redirect off a live slug', () => {
    expect(isCheckViolation(redirectTrigger(checkCode), SLUG_REDIRECT_NOT_LIVE)).toBe(true);
  });

  it('is a foreign key violation, and only the one it names', () => {
    const error = foreignKey(foreignKeyCode);
    expect(isForeignKeyViolation(error, POST_HEAD_SAME_POST)).toBe(true);
    expect(isForeignKeyViolation(error, POST_PUBLISHED_SAME_POST)).toBe(false);
    expect(isCheckViolation(error)).toBe(false);
  });

  it('does not take the immutability trigger for a foreign key', () => {
    const error = immutable(foreignKeyCode);
    expect(isForeignKeyViolation(error)).toBe(false);
    expect(isCheckViolation(error, REVISION_IMMUTABLE)).toBe(false);
  });
});

describe('isNotFound', () => {
  it('is P2025 and nothing else', () => {
    expect(isNotFound(NOT_FOUND)).toBe(true);
    expect(isNotFound(unique('P2002', POST_SLUG_UNIQUE))).toBe(false);
  });
});

describe('nothing here throws on a value that is not a database error', () => {
  it.each([[null], [undefined], ['a string'], [{}], [new Error('connect ECONNREFUSED')]])(
    'says no to %s',
    (value) => {
      expect(isUniqueViolation(value)).toBe(false);
      expect(violatedUniqueIndex(value, POST_SLUG_UNIQUE)).toBe(false);
      expect(isCheckViolation(value)).toBe(false);
      expect(isForeignKeyViolation(value)).toBe(false);
      expect(isNotFound(value)).toBe(false);
    },
  );
});
