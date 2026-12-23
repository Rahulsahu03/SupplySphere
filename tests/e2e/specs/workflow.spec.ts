import { test, expect } from '@playwright/test';

test.describe('SupplySphere End-to-End Manufacturing Workflow', () => {
  test('logs in as Procurement Officer, inspects dashboard and navigates modules', async ({ page }) => {
    await page.goto('/login');
    await expect(page.getByText('Sign in to SupplySphere')).toBeVisible();

    await page.getByText('Procurement Officer').click();
    await page.getByRole('button', { name: 'Sign In' }).click();

    await expect(page).toHaveURL(/\/dashboard/);
    await expect(page.getByText('Executive Operations Dashboard')).toBeVisible();
    await expect(page.getByText('Active Suppliers')).toBeVisible();

    await page.getByRole('link', { name: 'Purchase Orders' }).click();
    await expect(page).toHaveURL(/\/dashboard\/purchase-orders/);
    await expect(page.getByText('PO-2026-1001')).toBeVisible();
  });
});
