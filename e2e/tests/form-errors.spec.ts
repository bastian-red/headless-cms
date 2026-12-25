/**
 * What a form holds after it was sent.
 *
 * React 19 resets a form's fields once its action finishes, saved or refused.
 * Text boxes that carry their value back survive it; a select, a checkbox and a
 * plain field do not. `lib/submit-form.ts` prevents the reset.
 */
import { createPrismaClient } from '@cms/db';

import { PEOPLE, expect, formError, randomAddress, signIn, test } from '../fixtures';

const made = { emails: [] as string[], posts: [] as string[] };

test.afterAll(async () => {
  const db = createPrismaClient();
  try {
    await db.post.deleteMany({ where: { id: { in: made.posts } } });
    await db.user.deleteMany({ where: { email: { in: made.emails } } });
  } finally {
    await db.$disconnect();
  }
});

test('a failed sign-in keeps the email', async ({ page }) => {
  await page.goto('/sign-in');
  await page.getByLabel('Email').fill('someone@quire.test');
  await page.getByLabel('Password').fill('not-the-password');
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(formError(page)).toBeVisible();
  await expect(page.getByLabel('Email')).toHaveValue('someone@quire.test');
});

test('a refused person keeps every field, and a changed role stays selected', async ({ page }) => {
  await signIn(page, 'admin', '/studio/people');
  const form = page.locator('form', { hasText: 'Add a person' });
  const name = `Kept ${randomAddress()}`;
  const email = `kept-${randomAddress()}@quire.test`;
  await form.getByLabel('Name').fill(name);
  await form.getByLabel('Email').fill(PEOPLE.editor.email);
  await form.getByLabel('Password').fill('first-password-2026');
  await form.getByLabel('Role').selectOption('EDITOR');
  await form.getByRole('button', { name: 'Add person' }).click();
  await expect(form.locator('.form-error')).toBeVisible();
  await expect(form.getByLabel('Name')).toHaveValue(name);
  await expect(form.getByLabel('Email')).toHaveValue(PEOPLE.editor.email);
  await expect(form.getByLabel('Role')).toHaveValue('EDITOR');

  made.emails.push(email);
  await form.getByLabel('Email').fill(email);
  await form.getByLabel('Password').fill('first-password-2026');
  await form.getByRole('button', { name: 'Add person' }).click();
  await expect(form.getByRole('status')).toContainText('✓');
  await expect(form.getByLabel('Name')).toHaveValue('');

  const role = page.getByLabel(`Role for ${name}`);
  await expect(role).toHaveValue('EDITOR');
  await role.selectOption('ADMIN');
  await page.getByRole('button', { name: `Change role for ${name}` }).click();
  await expect(page.locator('.role-form', { has: role }).getByRole('status')).toContainText('✓');
  await expect(role).toHaveValue('ADMIN');
});

test('a refused save keeps the tags that were ticked', async ({ page }) => {
  await signIn(page, 'author');
  await page.getByRole('link', { name: 'New post' }).click();
  await page.getByLabel('Title').fill(`Kept tags ${randomAddress()}`);
  await page.getByRole('button', { name: 'Create draft' }).click();
  await page.waitForURL((url) => /^\/studio\/posts\/(?!new$)[^/]+$/u.test(url.pathname));
  made.posts.push(new URL(page.url()).pathname.split('/').at(-1)!);

  const tag = page.locator('.editor-tag-list input').first();
  const save = page.getByRole('button', { name: 'Save', exact: true });
  await tag.check();
  await page.getByLabel('Title', { exact: true }).fill(' ');
  await save.click();
  await expect(formError(page)).toBeVisible();
  await expect(tag).toBeChecked();

  await page.getByLabel('Title', { exact: true }).fill('Kept tags');
  await save.click();
  await expect(page.locator('.editor-state')).toContainText('Saved as revision 2');
  await expect(tag).toBeChecked();
  await page.reload();
  await expect(tag).toBeChecked();
});
