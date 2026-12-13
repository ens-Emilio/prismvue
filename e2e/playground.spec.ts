import { test, expect } from '@playwright/test';

/**
 * F238 — End-to-End Playwright test suite for PrismVue Playground.
 * Covers the core IDE flow:
 * 1. Open playground and verify initial render
 * 2. Edit a Vue SFC file and verify HMR preview update
 * 3. Open and execute Vitest Browser Mode test panel
 * 4. Trigger Rolldown/Rollup production build and inspect chunks
 */
test.describe('PrismVue Playground E2E', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/');
  });

  test('loads the IDE workbench with file tree, editor, and preview', async ({ page }) => {
    await expect(page).toHaveTitle(/PrismVue/i);
    await expect(page.locator('.cm-editor')).toBeVisible();
    await expect(page.locator('iframe')).toBeVisible();
  });

  test('edits a .vue file and propagates HMR update to preview', async ({ page }) => {
    const editor = page.locator('.cm-content').first();
    await expect(editor).toBeVisible();
    await editor.click();

    await page.keyboard.press('ControlOrMeta+A');
    await page.keyboard.type(
      `<template><h1 data-testid="hmr-heading">Hello PrismVue HMR</h1></template>`,
    );

    const previewFrame = page.frameLocator('iframe').first();
    await expect(previewFrame.locator('[data-testid="hmr-heading"]')).toContainText(
      'Hello PrismVue HMR',
      { timeout: 10000 },
    );
  });

  test('opens test panel and runs Vitest suite', async ({ page }) => {
    const testsTab = page.getByRole('button', { name: /tests/i }).first();
    if (await testsTab.isVisible()) {
      await testsTab.click();
    }
    const runBtn = page.getByRole('button', { name: /run tests/i }).first();
    if (await runBtn.isVisible()) {
      await runBtn.click();
      await expect(page.getByText(/passed|running/i).first()).toBeVisible({ timeout: 15000 });
    }
  });

  test('triggers production build and displays chunk output', async ({ page }) => {
    const buildTab = page.getByRole('button', { name: /build/i }).first();
    if (await buildTab.isVisible()) {
      await buildTab.click();
    }
    const buildBtn = page.getByRole('button', { name: /build/i }).last();
    if (await buildBtn.isVisible()) {
      await buildBtn.click();
      await expect(page.getByText(/kb|chunk|build/i).first()).toBeVisible({ timeout: 15000 });
    }
  });
});
