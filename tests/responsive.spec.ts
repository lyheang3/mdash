import { expect, test, type Page } from '@playwright/test';
import type { DashboardResponse } from '../src/types/domain';

declare global {
  interface Window {
    ditherDraws: number;
  }
}

const focusTitle = 'Verify the backup restore';
const nextStep = 'Compare the restored archive checksum';
const dockName = /^workspace (dock|shortcuts)$/i;

async function fixtureDashboard(page: Page, baseURL: string | undefined): Promise<DashboardResponse> {
  expect(baseURL).toBe('http://127.0.0.1:4788');
  const response = await page.request.get('/api/dashboard', { maxRedirects: 0, failOnStatusCode: true });
  const data: DashboardResponse = await response.json();
  expect(data.system.port).toBe(4788);
  expect(data.system.obsidianVaultPath).toMatch(/\/lifeos-e2e-[^/]+\/myvault$/);
  return data;
}

async function post(page: Page, path: string, data?: object) {
  const response = await page.request.post(`/api/${path}`, { data, maxRedirects: 0 });
  await expect(response).toBeOK();
}

test.describe('Responsive workspaces', () => {
  test.afterEach(async ({ page, baseURL }) => {
    await fixtureDashboard(page, baseURL);
    await post(page, 'reset');
  });

  for (const [width, height] of [[320, 640], [820, 1180], [1101, 760], [1920, 1080]]) {
    test(`Today and Home Lab keep their primary actions in reach at ${width}×${height}`, async ({ page, baseURL }) => {
      const { todayDate } = await fixtureDashboard(page, baseURL);
      await post(page, 'reset');
      await post(page, 'tasks', { title: 'Review backup logs', plannedDate: todayDate, projectSlug: 'homelab' });
      await post(page, 'tasks', { title: focusTitle, nextStep, isFocus: true, projectSlug: 'homelab' });

      await page.setViewportSize({ width, height });
      await page.goto('/');
      const panel = page.getByRole('tabpanel');
      const focus = panel.getByRole('button', { name: focusTitle, exact: true });
      const step = panel.getByText(nextStep, { exact: true });
      const capture = panel.getByRole('textbox', { name: /quick capture/i });
      await expect(focus).toHaveCount(1);
      for (const control of [focus, step, capture]) {
        await expect(control).toBeInViewport({ ratio: 1 });
      }
      await focus.click();
      const inspector = page.getByRole('dialog', { name: new RegExp(focusTitle) });
      await expect(inspector.getByRole('textbox', { name: /next step/i })).toHaveValue(nextStep);
      await page.keyboard.press('Escape');
      await expect(inspector).toHaveCount(0);

      const capturedTitle = `Log restore results at ${width}px`;
      await capture.click();
      await capture.fill(`${capturedTitle} @today`);
      await capture.press('Enter');
      await expect(panel.getByRole('button', { name: capturedTitle, exact: true })).toBeVisible();

      const dock = page.getByRole('navigation', { name: dockName });
      await dock.getByRole('button', { name: /^home lab$/i }).click();
      await expect(panel.getByRole('heading', { level: 1, name: /^home lab$/i })).toBeInViewport({ ratio: 1 });
      const sparkline = panel.getByRole('slider', { name: /latency sparkline/i });
      const probe = panel.getByRole('button', { name: /\bprobe\b/i });
      const status = panel.getByRole('status').filter({ hasText: /^responding$/i });
      await expect(sparkline).toHaveAttribute('aria-valuetext', /\d.*(?:milliseconds|ms)/i);
      for (const control of [status, sparkline, probe]) {
        await expect(control).toBeInViewport({ ratio: 1 });
      }
      expect(await panel.evaluate((el) => Math.max(
        el.scrollWidth - el.clientWidth,
        document.documentElement.scrollWidth - document.documentElement.clientWidth,
      ))).toBeLessThanOrEqual(1);

      const lastSample = Number(await sparkline.getAttribute('aria-valuemax'));
      await probe.click();
      await expect(sparkline).toHaveAttribute('aria-valuemax', String(lastSample + 1));
      await sparkline.press('Home');
      await expect(sparkline).toHaveAttribute('aria-valuenow', '0');
    });
  }
});

test('workspace switches keep one stage and the Today backdrop stops drawing at idle', async ({ page, baseURL }) => {
  await fixtureDashboard(page, baseURL);
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.addInitScript(() => {
    window.ditherDraws = 0;
    if (!window.WebGL2RenderingContext) return;
    const prototype = WebGL2RenderingContext.prototype;
    const draw = prototype.drawArrays;
    prototype.drawArrays = function (...args) {
      if (this.canvas instanceof HTMLCanvasElement && this.canvas.matches('canvas.industrial-backdrop')) {
        window.ditherDraws++;
      }
      return draw.apply(this, args);
    };
  });
  await page.goto('/');

  const stage = page.locator('#workspace-stage');
  const backdrop = page.locator('.industrial-backdrop');
  const canvas = page.locator('canvas.industrial-backdrop');
  const dock = page.getByRole('navigation', { name: dockName });
  const activePanel = page.getByRole('tabpanel');
  for (const name of ['Home Lab', 'Today', 'Projects', 'Today', 'Home Lab', 'Today']) {
    await dock.getByRole('button', { name, exact: true }).click();
    await expect(activePanel.getByRole('heading', { level: 1, name, exact: true })).toBeVisible();
    await expect(stage).toHaveCount(1);
    if (name === 'Today') await expect(backdrop).toHaveCount(1);
    else expect(await backdrop.count()).toBeLessThanOrEqual(1);
  }

  const draws = () => page.evaluate(() => window.ditherDraws);
  const drawsDuringIdleWindow = () => page.evaluate(async () => {
    const before = window.ditherDraws;
    await new Promise(resolve => setTimeout(resolve, 250));
    return window.ditherDraws - before;
  });
  const webgl = await page.evaluate(() => Boolean(document.createElement('canvas').getContext('webgl2')));
  if (webgl) {
    await expect(canvas).toHaveCount(1);
    await expect.poll(draws).toBeGreaterThan(0);
    await expect.poll(drawsDuringIdleWindow, { timeout: 3000 }).toBe(0);
    const before = await draws();
    await canvas.locator('..').hover({ position: { x: 12, y: 12 } });
    await expect.poll(draws).toBeGreaterThan(before);
    await expect.poll(drawsDuringIdleWindow, { timeout: 3000 }).toBe(0);
  } else {
    await expect(canvas).toHaveCount(0);
  }

  await page.emulateMedia({ reducedMotion: 'reduce' });
  await expect(backdrop).toHaveCount(1);
  await expect(canvas).toHaveCount(0);
  await backdrop.locator('..').hover({ position: { x: 16, y: 12 } });
  expect(await drawsDuringIdleWindow()).toBe(0);
});
