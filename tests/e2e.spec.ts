import { expect, test, type Locator, type Page } from '@playwright/test';
import { addDaysYmd } from '../src/lib/date';
import type { DashboardResponse } from '../src/types/domain';

const gazebo = 'Verify Gazebo base stop';
const habit = '30m spoken English';
const errors = new WeakMap<Page, string[]>();

async function dashboard(page: Page): Promise<DashboardResponse> {
  return (await page.request.get('/api/dashboard', { failOnStatusCode: true })).json();
}

async function post(page: Page, path: string, data?: object) {
  return (await page.request.post('/api/' + path, { data, failOnStatusCode: true })).json();
}

test.beforeEach(async ({ page, baseURL }) => {
  expect(baseURL).toBe('http://127.0.0.1:4788');
  const { system } = await dashboard(page);
  expect(system.obsidianVaultPath).toMatch(/\/lifeos-e2e-[^/]+\/myvault$/);
  expect(system.port).toBe(4788);
  const issues: string[] = [];
  errors.set(page, issues);
  page.on('pageerror', error => issues.push(error.message));
  page.on('console', message => {
    if (message.type() === 'error') issues.push(message.text());
  });
});

test.afterEach(({ page }) => {
  expect(errors.get(page)).toEqual([]);
});

function button(scope: Page | Locator, name: string) {
  return scope.getByRole('button', { name, exact: true });
}

async function enter(field: Locator, value: string) {
  await field.fill(value);
  await field.press('Enter');
}

function todayCell(data: DashboardResponse) {
  return data.activityGrid.find(cell => cell.ymd === data.todayDate);
}

async function capture(page: Page, name: string) {
  if (process.env.CAPTURE_SCREENSHOTS !== '1') return;
  const { width, height } = page.viewportSize()!;
  await page.mouse.move(0, 0);
  await page.evaluate(async () => {
    window.scrollTo(0, 0);
    await document.fonts.ready;
  });
  await expect(page.locator('[aria-busy="true"]:visible, [data-motion]:visible[style*="opacity"], .toast')).toHaveCount(0);
  await expect(page.getByRole('tabpanel')).toBeInViewport();
  await expect.poll(() => page.getByRole('tabpanel').evaluate(el => Math.round(el.getBoundingClientRect().left))).toBe(0);
  await page.screenshot({
    path: `qa/lifeos/${name}-${width}x${height}.png`,
    fullPage: width === 1440 && name !== 'today-morph-inspector',
    animations: 'disabled',
  });
}

function expectEmpty(data: DashboardResponse) {
  expect(data).toMatchObject({
    todayTasks: [], inboxTasks: [], plannedFutureTasks: [], doneTasks: [],
    habits: [], wins: [], todayReflection: '', focusTask: null, interruptedTask: null,
  });
  expect(data.todayEvents.some(event => event.source === 'custom')).toBe(false);
  expect(data.system.icsPath).toMatch(/\/camtech-2026-2027\.ics$/);
  expect(data.calendarStatus).toBe('loaded');
  expect(data.system.calendarEventCount).toBeGreaterThan(0);
  expect(data.system.calendarError).toBeUndefined();
}

test('fresh boot loads CamTech and distinguishes untracked days from zero activity', async ({ page }) => {
  const data = await dashboard(page);
  expectEmpty(data);
  expect(data.activityGrid).toHaveLength(112);
  const earlier = data.activityGrid.filter(c => c.ymd < data.todayDate);
  expect(earlier.length).toBeGreaterThan(0);
  expect(earlier.every(c => c.state === 'pre_epoch')).toBe(true);
  expect(todayCell(data)).toMatchObject({ state: 'zero', totalPoints: 0 });

  await page.goto('/');
  const grid = page.getByRole('group', { name: 'Daily activity' });
  await expect(grid.getByRole('button')).toHaveCount(112);
  await expect(grid.locator('[data-state="pre_epoch"]')).toHaveCount(earlier.length);
  await expect(grid.locator('[aria-current="date"]')).toHaveAttribute('data-state', 'zero');
  await expect(page).toHaveTitle('LifeOS');
  expect(await page.content()).not.toMatch(new RegExp('lo' + 'py', 'i'));
  await expect(page.locator('html[data-palette="linear"][data-mode="dark"]')).toHaveCSS('background-color', 'rgb(8, 9, 10)');
  await expect(page.getByRole('button', { name: /^(Light|Classic|Neon)$/i, includeHidden: true })).toHaveCount(0);
  await expect(page.getByRole('tabpanel')).not.toContainText(/Focus Studio/i);
  const contrasts = await page.evaluate(() => {
    const parse = (s: string) => (s.match(/[\d.]+/g) ?? []).map(Number);
    const lin = (c: number) => {
      const v = c / 255;
      return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
    };
    const lum = (rgb: number[]) => 0.2126 * lin(rgb[0]) + 0.7152 * lin(rgb[1]) + 0.0722 * lin(rgb[2]);
    const composite = (fg: number[], bg: number[]) => {
      const a = fg.length >= 4 ? fg[3] : 1;
      return [0, 1, 2].map((i) => fg[i] * a + bg[i] * (1 - a));
    };
    const ratio = (sel: string) => {
      const el = document.querySelector(sel) as HTMLElement;
      const border = parse(getComputedStyle(el).borderTopColor);
      let bg = parse(getComputedStyle(el).backgroundColor);
      let p = el.parentElement;
      while ((bg.length >= 4 && bg[3] === 0) && p) {
        bg = parse(getComputedStyle(p).backgroundColor);
        p = p.parentElement;
      }
      const l1 = lum(composite(border, bg));
      const l2 = lum(bg);
      return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
    };
    return {
      segments: ratio('.nx-segments'),
      dock: ratio('.os-dock-btn'),
      preEpoch: ratio('.day[data-state="pre_epoch"]'),
    };
  });
  expect(contrasts.segments).toBeGreaterThanOrEqual(3);
  expect(contrasts.dock).toBeGreaterThanOrEqual(3);
  expect(contrasts.preEpoch).toBeGreaterThanOrEqual(3);
});

const names = ['Today', 'Projects', 'Home Lab', 'Calendar', 'Research', 'Vault'];
const hashes = ['home', 'projects', 'homelab', 'planner', 'research', 'vault'];

function tab(page: Page, index: number) {
  return page.getByRole('tab', { name: `0${index + 1} · ${names[index]}`, exact: true });
}

async function selected(page: Page, index: number) {
  const hash = hashes[index];
  await expect(page).toHaveURL('/#' + hash);
  await expect(tab(page, index)).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByRole('tabpanel')).toHaveId('os-panel-' + hash);
  await expect(page.locator('.embla__slide[inert][aria-hidden="true"]')).toHaveCount(5);
}

test.describe('Workspace', () => {
  test.beforeEach(async ({ page }) => {
    await post(page, 'reset');
  });

  test('workspace tabs, arrows, shortcuts and desktop dock synchronize with Embla', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByRole('tablist', { name: 'Workspaces' }).getByRole('tab')).toHaveCount(6);
    for (const i of names.keys()) {
      await tab(page, i).click();
      await selected(page, i);
    }
    await page.keyboard.press('ArrowRight');
    await selected(page, 0);
    await expect(tab(page, 0)).toBeFocused();
    await page.keyboard.press('ArrowLeft');
    await selected(page, 5);
    await expect(tab(page, 5)).toBeFocused();
    for (const i of names.keys()) {
      await page.keyboard.press('Alt+' + (i + 1));
      await selected(page, i);
    }
    const dock = page.getByRole('navigation', { name: 'Workspace dock' });
    for (const [i, name] of names.entries()) {
      const item = button(dock, name);
      await item.click();
      await selected(page, i);
      await expect(item).toHaveAttribute('aria-current', 'page');
      await expect(dock.locator('.os-dock-pip')).toHaveCount(1);
      await expect(dock.locator('.os-dock-slot:has([aria-current="page"]) .os-dock-pip')).toBeVisible();
    }
    await page.goBack();
    await selected(page, 4);
    await tab(page, 0).click();
    await selected(page, 0);
    await expect.poll(() => page.getByRole('tabpanel').evaluate(el => Math.round(el.getBoundingClientRect().left))).toBe(0);
    const sawMidSlide = page.evaluate(() => new Promise<boolean>((resolve) => {
      const target = document.getElementById('os-panel-vault')!;
      let frames = 0;
      const tick = () => {
        const left = target.getBoundingClientRect().left;
        if (left > 1 && left < window.innerWidth - 1) return resolve(true);
        if (++frames > 45) return resolve(false);
        requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    }));
    await tab(page, 5).click();
    expect(await sawMidSlide).toBe(true);
    await selected(page, 5);
  });

  test('quick capture morphs into an inspector with subtask credit and a persistent resume note', async ({ page }) => {
    await page.goto('/');
    await enter(page.getByRole('textbox', { name: 'Quick capture' }), gazebo + ' /cashew-s3 @today');
    const row = page.getByRole('article').filter({ hasText: gazebo });
    await expect(row.getByRole('link', { name: '/cashew-s3' })).toBeVisible();
    const { todayDate, todayTasks } = await dashboard(page);
    expect(todayTasks).toMatchObject([{ title: gazebo, projectSlug: 'cashew-s3', plannedDate: todayDate }]);

    const trigger = button(row, gazebo);
    await trigger.click();
    const inspector = page.getByRole('dialog', { name: 'Inspect ' + gazebo });
    await expect(inspector).toBeVisible();
    expect(await inspector.evaluate(el => el.contains(document.activeElement))).toBe(true);
    expect(await inspector.evaluate(el => el.closest('.embla__container') === null)).toBe(true);
    for (const title of ['Log velocity commands', 'Verify the watchdog']) {
      await enter(inspector.getByRole('textbox', { name: 'Add subtask' }), title);
      await expect(inspector.getByRole('checkbox', { name: title })).toBeVisible();
    }
    const meter = inspector.getByRole('meter', { name: 'Subtask completion' });
    await expect(meter).toHaveAttribute('aria-valuenow', '0');
    await expect(meter).toHaveAttribute('aria-valuemax', '2');
    const firstStep = inspector.getByRole('checkbox', { name: 'Log velocity commands' });
    await firstStep.click();
    await expect(firstStep).toBeChecked();
    await expect(meter).toHaveAttribute('aria-valuenow', '1');
    await capture(page, 'today-morph-inspector');
    const partial = await dashboard(page);
    expect(partial.todayTasks).toMatchObject([{ id: todayTasks[0].id, status: 'planned', completedAt: null }]);
    expect(todayCell(partial)).toMatchObject({ state: 'active', totalPoints: 1, completedSubtasks: 1, completedTasks: 0 });

    const note = 'Check cmd_vel watchdog timeout';
    await enter(inspector.getByLabel('Where to resume'), note);
    await expect(button(inspector, 'Resume')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(inspector).toHaveCount(0);
    await expect(trigger).toBeFocused();
    await expect(page.getByRole('group', { name: 'Daily activity' }).locator('[aria-current="date"]'))
      .toHaveAttribute('data-state', 'active');
    await page.reload();
    const banner = page.locator('.resume');
    await expect(banner.locator('p')).toHaveText(note);
    await expect(banner.locator('strong')).toHaveText(gazebo);
    await button(banner, 'Resume').click();
    await expect(banner).toHaveCount(0);
    expect(await dashboard(page)).toMatchObject({ interruptedTask: null, focusTask: { title: gazebo, resumeNote: note } });

    await row.getByRole('checkbox', { name: 'Complete ' + gazebo }).click();
    await expect(row).toHaveCount(0);
    const done = await dashboard(page);
    expect(done.todayTasks).toEqual([]);
    expect(todayCell(done)).toMatchObject({ totalPoints: 2, completedTasks: 1, completedSubtasks: 1 });
    await button(page, 'Undo').click();
    await expect(button(row, 'Subtasks · 1/2')).toBeVisible();
    const restored = await dashboard(page);
    expect(restored.todayTasks).toMatchObject([{ id: todayTasks[0].id, status: 'planned', completedAt: null }]);
    expect(restored.doneTasks).toEqual([]);
    expect(todayCell(restored)).toEqual(todayCell(partial));

    await button(row, gazebo).click();
    await expect(inspector).toBeVisible();
    await page.setViewportSize({ width: 390, height: 844 });
    await page.keyboard.press('Escape');
    await button(page.getByRole('navigation', { name: 'Workspace shortcuts' }), 'Projects').click();
    await page.setViewportSize({ width: 1440, height: 900 });
    await tab(page, 0).click();
    await expect(inspector).toHaveCount(0);
  });

  test('planning an Inbox task for Today preserves its separate deadline', async ({ page }) => {
    const { todayDate } = await dashboard(page);
    const deadlineDate = addDaysYmd(todayDate, 14);
    const title = 'Submit FECO205 lab report';
    await page.goto('/');
    await button(page, 'Details').click();
    await page.getByTestId('quick-capture-title').fill(title);
    await page.getByTestId('quick-capture-dest-inbox').click();
    await page.getByTestId('quick-capture-area').selectOption('university');
    await page.getByTestId('quick-capture-deadline').fill(deadlineDate);
    await page.getByTestId('quick-capture-submit').click();
    await page.getByRole('tabpanel').getByText('Inbox · 1', { exact: true }).click();
    const { inboxTasks } = await dashboard(page);
    expect(inboxTasks).toMatchObject([{ title, plannedDate: null, deadlineDate }]);
    await button(page, 'Plan today').click();
    await expect(page.getByRole('tabpanel').getByText('Inbox · 0', { exact: true })).toBeVisible();
    const planned = await dashboard(page);
    expect(planned.inboxTasks).toEqual([]);
    expect(planned.todayTasks).toMatchObject([{ id: inboxTasks[0].id, plannedDate: todayDate, deadlineDate }]);
    const complete = page.getByRole('checkbox', { name: 'Complete ' + title });
    await complete.click();
    await expect(complete).toHaveCount(0);
    const done = await dashboard(page);
    expect(done.todayTasks).toEqual([]);
    expect(todayCell(done)).toMatchObject({ totalPoints: 1, completedTasks: 1 });
    await button(page, 'Undo').click();
    await expect(complete).toBeVisible();
    const restored = await dashboard(page);
    expect(restored.todayTasks).toEqual(planned.todayTasks);
    expect(restored.doneTasks).toEqual([]);
    expect(todayCell(restored)).toEqual(todayCell(planned));
  });

  test('top bar focus timer counts wall time once through reload, pause and reset', async ({ page }) => {
    await page.goto('/');
    const pill = page.getByRole('banner').getByRole('button', { name: /^Focus timer/ });
    const timer = page.getByRole('dialog', { name: 'Focus timer' });
    await pill.click();
    const start = button(timer, 'Start');
    await expect(start).toBeVisible();
    const before = Date.now();
    await start.click();
    await expect(button(timer, 'Pause')).toBeVisible();
    const { startedAt } = (await dashboard(page)).focusTimer;
    expect(startedAt).toBeTruthy();
    await page.waitForTimeout(1100);
    let delayedOnce = false;
    await page.route('**/api/dashboard', async (route) => {
      if (!delayedOnce) {
        delayedOnce = true;
        const response = await route.fetch();
        await new Promise((r) => setTimeout(r, 1500));
        await route.fulfill({ response });
      } else {
        await route.continue();
      }
    });
    await page.reload();
    await expect(pill).toContainText(/24:\d\d/);
    await page.unroute('**/api/dashboard');
    const { focusTimer } = await dashboard(page);
    expect(focusTimer).toMatchObject({ running: true, startedAt });
    expect(focusTimer.elapsedSeconds).toBeGreaterThanOrEqual(2);
    expect(focusTimer.elapsedSeconds).toBeLessThanOrEqual(Math.floor((Date.now() - before) / 1000));
    await pill.click();
    await button(timer, 'Pause').click();
    await expect(start).toBeVisible();
    const paused = (await dashboard(page)).focusTimer;
    expect(paused.running).toBe(false);
    expect(paused.elapsedSeconds).toBeGreaterThanOrEqual(2);
    expect(paused.elapsedSeconds).toBeGreaterThanOrEqual(focusTimer.elapsedSeconds);
    expect(paused.elapsedSeconds).toBeLessThanOrEqual(Math.floor((Date.now() - before) / 1000));
    await button(timer, 'Reset').click();
    await expect(timer.locator('output')).toHaveText('25:00');
    expect((await dashboard(page)).focusTimer).toMatchObject({ running: false, elapsedSeconds: 0 });

    // Skew browser wall clock +60s and confirm monotonic client + server-authoritative pause stay uninflated
    await page.evaluate(() => {
      const real = Date.now.bind(Date);
      Date.now = () => real() + 60_000;
    });
    await start.click();
    await expect(button(timer, 'Pause')).toBeVisible();
    await page.waitForTimeout(1100);
    await expect(pill).toContainText(/^24:5\d$/);
    await button(timer, 'Pause').click();
    await expect(start).toBeVisible();
    const skewedPaused = (await dashboard(page)).focusTimer;
    expect(skewedPaused.running).toBe(false);
    expect(skewedPaused.elapsedSeconds).toBeGreaterThanOrEqual(1);
    expect(skewedPaused.elapsedSeconds).toBeLessThan(15);
  });

  test('velocity chart supports pointer and keyboard scrubbing', async ({ page }) => {
    await populate(page);
    await page.goto('/');
    await button(page, 'Chart').click();
    const chart = page.getByRole('slider', { name: '16-week activity velocity' });
    await expect(chart).toBeVisible();
    await capture(page, 'today-velocity-chart');
    for (const [key, index] of [['Home', '0'], ['ArrowRight', '1'], ['ArrowLeft', '0'], ['End', '111']]) {
      const previous = await chart.getAttribute('aria-valuetext');
      await chart.press(key);
      await expect(chart).toHaveAttribute('aria-valuenow', index);
      await expect(chart).not.toHaveAttribute('aria-valuetext', previous!);
    }
    const last = await chart.getAttribute('aria-valuetext');
    await chart.hover();
    await expect(chart).toHaveAttribute('aria-valuenow', /^(55|56)$/);
    await expect(chart).not.toHaveAttribute('aria-valuetext', last!);
    await expect(chart).toHaveAttribute('aria-valuetext', /Before start/);

    const target107 = await chart.evaluate((svg) => {
      const el = svg as SVGSVGElement;
      const bar = el.querySelectorAll('.velocity-bar')[107] as SVGRectElement;
      const x = Number(bar.getAttribute('x')) + Number(bar.getAttribute('width')) / 2;
      const pt = new DOMPoint(x, 74).matrixTransform(el.getScreenCTM()!);
      return { x: pt.x, y: pt.y };
    });
    await page.mouse.move(target107.x, target107.y);
    await expect(chart).toHaveAttribute('aria-valuenow', '107');
  });

  test('Home Lab measures a fresh health probe and shows telemetry', async ({ page }) => {
    await populate(page);
    await page.goto('/#homelab');
    const panel = page.getByRole('tabpanel');
    const spark = panel.getByRole('slider', { name: 'Nexus API latency sparkline' });
    await expect(spark).toHaveAttribute('aria-valuetext', /\d+\.\d milliseconds/);
    const samples = Number(await spark.getAttribute('aria-valuemax'));
    const response = page.waitForResponse('**/api/health');
    await button(page, 'Probe').click();
    expect((await response).ok()).toBe(true);
    await expect(spark).toHaveAttribute('aria-valuemax', String(samples + 1));
    await expect(panel.getByRole('status').filter({ hasText: /^Responding$/ })).toBeVisible();
    expect((await dashboard(page)).system.lanUrls).toEqual([]);
    await expect(panel.getByText('Local only', { exact: true })).toBeVisible();
    await expect(panel.getByText(/Safari/)).toHaveCount(0);
    for (const name of ['AI Budget Ledger', 'CamTech ICS', 'Vault Notes', '/homelab Subtasks']) {
      await expect(page.getByRole('heading', { name, exact: true })).toBeVisible();
    }
    await capture(page, 'homelab-telemetry');
  });

  test('a completed habit contributes one point and persists with reflection', async ({ page }) => {
    await page.goto('/');
    await button(page, 'Add habit').click();
    await enter(page.getByRole('textbox', { name: 'Habit name' }), habit);
    const check = page.getByRole('checkbox', { name: habit });
    const meter = page.getByRole('meter', { name: 'Daily habit completion' });
    await expect(meter).toHaveAttribute('aria-valuenow', '0');
    await check.click();
    await expect(meter).toHaveAttribute('aria-valuenow', '1');
    await expect(page.getByRole('heading', { name: 'Daily habits · 1/1' })).toBeVisible();
    const reflection = 'Explained the controller timeout in English.';
    const input = page.getByRole('textbox', { name: 'Reflection' });
    await enter(input, reflection);
    await expect(page.getByText('Reflection saved')).toBeVisible();
    await page.reload();
    await expect(check).toBeChecked();
    await expect(input).toHaveValue(reflection);
    expect(todayCell(await dashboard(page))).toMatchObject({ totalPoints: 1, completedHabits: 1 });
  });

  test('University renders five courses and imports a Classroom assignment only once', async ({ page }) => {
    await page.goto('/');
    await tab(page, 1).click();
    const courses = page.locator('.course strong');
    await expect(courses).toHaveCount(5);
    for (const code of ['FECO201', 'FESE207', 'FECO202', 'FESE206', 'FECO205']) {
      await expect(courses.filter({ hasText: code })).toBeVisible();
    }
    const due = addDaysYmd((await dashboard(page)).todayDate, 14);
    const title = 'FECO205 graph traversal lab';
    const steps = ['Trace the queue', 'Submit the lab report'];
    const rawText = [
      'From: Mr. Chorn Sopheaktra', 'Subject: ' + title, '', 'Due ' + due,
      'https://classroom.google.com/c/123/a/456', ...steps.map(step => '- ' + step),
    ].join('\n');
    const notice = page.getByRole('textbox', { name: 'Paste notice' });
    await notice.fill(rawText);
    await button(page, 'Preview').click();
    await expect(page.getByLabel('Due date', { exact: true })).toHaveValue(due);
    await expect(page.getByLabel('Subtasks, one per line')).toHaveValue(steps.join('\n'));
    expect((await dashboard(page)).classroomItems).toEqual([]);
    await button(page, 'Import').click();
    await expect(button(page, 'Delete notice ' + title)).toBeVisible();
    const { classroomItems, inboxTasks } = await dashboard(page);
    expect(inboxTasks).toMatchObject([{
      title, projectSlug: 'university', deadlineDate: due, subtasks: steps.map(title => ({ title })),
    }]);
    expect(classroomItems).toMatchObject([{ title, taskId: inboxTasks[0].id }]);
    await button(page, 'Close notification').click();
    await capture(page, 'projects-university');

    await notice.fill(rawText);
    await button(page, 'Preview').click();
    await expect(page.getByText('Already imported.')).toBeVisible();
    await expect(button(page, 'Import')).toHaveCount(0);
    expect(await post(page, 'classroom/ingest', { rawText, createTask: true })).toEqual(classroomItems[0]);
    expect((await dashboard(page)).classroomItems).toEqual(classroomItems);
    expect(await (await page.request.get('/api/tasks')).json()).toEqual(inboxTasks);
  });

  test('Cashew milestones start as Next or Proposed and promote to real Inbox tasks', async ({ page }) => {
    await page.goto('/');
    await page.getByRole('tabpanel').locator('.bento a[href="#projects/cashew-s3"]').click();
    await expect(page).toHaveURL('/#projects/cashew-s3');
    await expect(page.getByRole('heading', { name: 'Cashew Robotics · S3' })).toBeVisible();
    await page.reload();
    await expect(page).toHaveURL('/#projects/cashew-s3');
    await expect(page.getByRole('heading', { name: 'Cashew Robotics · S3' })).toBeVisible();
    const milestones = page.locator('.milestone');
    await expect(milestones.locator('.pill')).toHaveText([
      'Next', 'Next', 'Proposed', 'Proposed', 'Proposed', 'Proposed', 'Proposed', 'Proposed', 'Proposed',
    ]);
    const first = milestones.first();
    const title = await first.locator('strong').innerText();
    await button(first, 'Task').click();
    await expect(first.getByText('Added')).toBeVisible();
    await expect(page.getByRole('article').filter({ has: button(page, title) })).toBeVisible();
    expect((await dashboard(page)).inboxTasks).toMatchObject([{
      title, projectSlug: 'cashew-s3', completedAt: null, nextStep: await first.locator('p').innerText(),
    }]);
    await button(page, 'Close notification').click();
    await capture(page, 'projects-cashew-s3');
  });

  test('Calendar & Week persists and deletes a custom event', async ({ page }) => {
    await page.goto('/#planner');
    await expect(page.getByRole('group', { name: 'Calendar view' })).toBeVisible();
    await button(page.getByRole('tabpanel').locator('.page-head'), 'Event').click();
    const dialog = page.getByRole('dialog', { name: 'Add event' });
    const title = 'Gazebo demo rehearsal';
    await dialog.getByLabel('Title').fill(title);
    await dialog.getByLabel('Start').fill('15:00');
    await dialog.getByLabel('End').fill('16:00');
    await dialog.getByLabel('Project').selectOption('cashew-s3');
    await button(dialog, 'Save').click();
    const remove = button(page, 'Delete event ' + title);
    await expect(remove).toBeVisible();
    await page.reload();
    await expect(remove).toBeVisible();
    const events = (await dashboard(page)).todayEvents;
    expect(events.filter(e => e.source === 'custom')).toMatchObject([{ title, projectSlug: 'cashew-s3' }]);
    page.once('dialog', dialog => dialog.accept());
    await remove.click();
    await expect(remove).toHaveCount(0);
    expect((await dashboard(page)).todayEvents).toEqual(events.filter(e => e.source !== 'custom'));
  });

  test('research shows the champion, matching scores, four rounds and selected rules', async ({ page }) => {
    await page.goto('/#research');
    await expect(page.getByText('Champion', { exact: true })).toBeVisible();
    await expect(page.locator('.champion')).toHaveText(/^83 · .+ · 95\.3%$/);
    await expect(page.locator('.research .nx-row strong')).toHaveText(['R1', 'R2', 'R3', 'Final']);
    const table = page.getByRole('region', { name: 'Weighted audit matrix' }).getByRole('table');
    await expect(table.locator('thead th')).toHaveText(['Criterion', 'Weight', 'CX', '85', '83']);
    await expect(table.getByRole('row', { name: /Weighted total/ }).locator('strong'))
      .toHaveText(['84.5%', '93.0%', '95.3%']);
    const { decisionBracket } = await dashboard(page);
    expect(decisionBracket?.synthesizedRules.length).toBeGreaterThan(0);
    await expect(page.getByRole('listitem')).toHaveText(decisionBracket!.synthesizedRules);
    const references = page.getByRole('region', { name: 'Reference library attribution matrix' }).getByRole('table');
    for (const library of ['motion', 'embla-carousel-react']) {
      await expect(references.getByRole('row').filter({ has: page.getByText(library, { exact: true }) })).toContainText('MIT');
    }
    await capture(page, 'research-bracket');
    for (const name of ['Wireframe UI', 'Fine Dot', 'Layout Scan']) {
      await button(page, name).click();
      await expect(page.locator('.t-gen')).toBeVisible();
      await expect(page.locator('.t-gen')).toHaveCount(0);
    }
  });

  test('active recall and personal wins survive reload', async ({ page }) => {
    await page.goto('/#projects/university');
    await button(page.locator('.course').filter({ hasText: 'FECO205' }), 'Log study').click();
    await page.getByLabel('Topic', { exact: true }).fill('Breadth-first search');
    await page.getByLabel('Predict', { exact: true }).fill('The queue visits each level in order.');
    await button(page, 'Save').click();
    const session = page.locator('summary').filter({ hasText: 'FECO205 · Breadth-first search' });
    await expect(session).toBeVisible();
    await page.reload();
    await session.click();
    await expect(page.getByText('The queue visits each level in order.')).toBeVisible();
    await page.getByRole('navigation', { name: 'Select project' }).getByRole('link', { name: '/personal' }).click();
    const win = 'Traced the queue without hints';
    await page.getByTestId('win-title-input').fill(win);
    await page.getByTestId('win-category-select').selectOption('Study');
    await page.getByTestId('log-win-btn').click();
    await expect(page.getByTestId('wins-grid')).toContainText(win);
    await page.reload();
    await expect(page.getByTestId('wins-grid')).toContainText(win);
  });

  test('private notes stay off Today and a saved note survives reload and two-step reset', async ({ page }) => {
    const profile = '02-Identity/Profile.md';
    const normal = '03-Work/Cashew-Robotics-S3.md';
    const secret = 'Private rehearsal notes for the orchard demonstration.';
    const preview = page.getByTestId('vault-markdown-preview');
    const activePath = page.getByTestId('vault-active-path');
    await populate(page);
    await page.goto('/');
    await expect(page.getByRole('heading', { name: 'Today', exact: true })).toBeVisible();
    const initialDash = await dashboard(page);
    expect(await page.content()).not.toContain(secret);
    expect(JSON.stringify(initialDash)).not.toContain(secret);
    expect(initialDash.vaultFiles.some(f => f.visibility === 'private')).toBe(false);
    expect(initialDash.vaultStats).toMatchObject({ total: 3, normal: 2, private: 1 });
    await tab(page, 5).click();
    const privateFile = page.getByTestId('vault-file-' + profile);
    await expect(privateFile.getByText('Private', { exact: true })).toBeVisible();
    await privateFile.click();
    await expect(activePath).toHaveText(profile);
    await expect(page.getByRole('region', { name: 'Markdown note' }).getByText('Private', { exact: true })).toBeVisible();
    await expect(preview).toContainText(secret);
    const unsavedSecret = 'Unsaved private draft secret 991.';
    await page.getByTestId('vault-mode-raw').click();
    const rawEditor = page.getByTestId('vault-raw-editor');
    await rawEditor.fill((await rawEditor.inputValue()) + '\n' + unsavedSecret);
    page.once('dialog', d => d.dismiss());
    await tab(page, 0).click();
    await expect(page.getByRole('heading', { name: 'Vault', exact: true })).toBeVisible();
    await expect(rawEditor).toHaveValue(new RegExp(unsavedSecret));
    page.once('dialog', d => d.accept());
    await tab(page, 0).click();
    await expect(page.getByRole('heading', { name: 'Today', exact: true })).toBeVisible();
    await expect(preview).toHaveCount(0);
    expect(await page.locator('body').textContent()).not.toContain(secret);
    expect(await page.locator('body').innerHTML()).not.toContain(secret);
    expect(await page.locator('body').textContent()).not.toContain(unsavedSecret);
    expect(await page.locator('body').innerHTML()).not.toContain(unsavedSecret);

    await tab(page, 5).click();
    await privateFile.click();
    await expect(activePath).toHaveText(profile);
    await expect(preview).toContainText(secret);
    await expect(preview).not.toContainText(unsavedSecret);
    await page.getByTestId('vault-mode-raw').click();
    const savedPrivate = (await rawEditor.inputValue()).trimEnd() + '\nSaved private check.';
    await rawEditor.fill(savedPrivate);
    await page.getByTestId('vault-save-btn').click();
    await expect(page.getByText('Private note saved', { exact: true })).toBeVisible();
    await tab(page, 0).click();
    await expect(page.getByRole('heading', { name: 'Today', exact: true })).toBeVisible();
    await expect(page.locator('body')).not.toContainText(profile);
    await tab(page, 5).click();
    const normalFile = page.getByTestId('vault-file-' + normal);
    await normalFile.click();
    await expect(activePath).toHaveText(normal);
    await expect(preview).toContainText('Gazebo safety check');
    await capture(page, 'vault-desktop');
    await page.getByTestId('vault-mode-raw').click();
    const editor = page.getByTestId('vault-raw-editor');
    const saved = (await editor.inputValue()).trimEnd() + '\n\nRecord the stop latency in milliseconds.';
    await editor.fill(saved);
    await page.getByTestId('vault-save-btn').click();
    await expect(page.getByText('Saved ' + normal)).toBeVisible();
    await page.reload();
    await normalFile.click();
    await expect(activePath).toHaveText(normal);
    await page.getByTestId('vault-mode-raw').click();
    await expect(editor).toHaveValue(saved);

    const before = await dashboard(page);
    expect(before.todayTasks).toHaveLength(3);
    expect(before.habits).toHaveLength(1);
    expect(before.todayEvents.some(event => event.source === 'custom')).toBe(true);

    await privateFile.click();
    await expect(activePath).toHaveText(profile);
    await expect(editor).toHaveValue(savedPrivate);
    const draftMarker = 'Unsaved private draft before reset 404.';
    const resetDraft = savedPrivate + '\n' + draftMarker;
    await editor.fill(resetDraft);
    await button(page, 'Settings').click();
    const reset = button(page, 'Clear app data');
    await reset.click();
    await expect(page.getByText('This cannot be undone. Clear all app data?')).toBeVisible();
    expect((await dashboard(page)).todayTasks).toEqual(before.todayTasks);
    const prompts: string[] = [];
    page.on('dialog', dialog => {
      prompts.push(dialog.message());
      return prompts.length === 1 ? dialog.dismiss() : dialog.accept();
    });
    await reset.click();
    const discard = 'Discard unsaved private note edits?';
    expect(prompts).toEqual([discard]);
    await button(page, 'Close settings').click();
    await expect(editor).toHaveValue(resetDraft);
    expect(await dashboard(page)).toMatchObject({
      todayTasks: before.todayTasks, habits: before.habits, todayEvents: before.todayEvents,
    });
    await expect(page.locator('#workspace-stage')).toHaveCount(1);

    await button(page, 'Settings').click();
    await reset.click();
    await expect(page.getByText('This cannot be undone. Clear all app data?')).toBeVisible();
    await reset.click();
    await expect(page.getByText('App data cleared. Vault files preserved.')).toBeVisible();
    expect(prompts).toEqual([discard, discard]);
    await selected(page, 0);
    await expect(page.getByRole('tabpanel').getByText(/No tasks planned/)).toBeVisible();
    await expect(page.locator('#workspace-stage')).toHaveCount(1);
    await expect(page.locator('.embla__slide')).toHaveCount(6);
    await expect(editor).toHaveCount(0);
    await expect(preview).toHaveCount(0);
    await expect(privateFile).toHaveCount(0);
    for (const task of before.todayTasks) await expect(page.locator('body')).not.toContainText(task.title);
    const html = await page.content();
    expect(html).not.toContain(secret);
    expect(html).not.toContain(draftMarker);
    expect(html).not.toContain(profile);
    const after = await dashboard(page);
    expectEmpty(after);
    expect(after.vaultFiles).toEqual(before.vaultFiles);
    expect(after.vaultStats).toEqual(before.vaultStats);
    const note = await page.request.get('/api/vault/file', { params: { path: normal } });
    expect(await note.json()).toMatchObject({ content: saved, visibility: 'normal' });
    const privateNote = await page.request.get('/api/vault/file', { params: { path: profile } });
    expect(await privateNote.json()).toMatchObject({ content: savedPrivate, visibility: 'private' });
  });

  async function failNextRequest(page: Page, path: string) {
    await page.evaluate(path => {
      const browser: Window = window;
      const original = browser.fetch;
      browser.fetch = (input, init) => {
        if (input !== path) return original(input, init);
        browser.fetch = original;
        return Promise.resolve(Response.json({ error: 'Unavailable ' + path }, { status: 503 }));
      };
    }, path);
  }

  test('rejected reset preserves private edits and the current workspace', async ({ page }) => {
    await populate(page);
    await page.goto('/#vault');
    await page.getByTestId('vault-file-02-Identity/Profile.md').click();
    await page.getByTestId('vault-mode-raw').click();
    const editor = page.getByTestId('vault-raw-editor');
    const draft = 'Keep this private draft after a rejected reset';
    await editor.fill(draft);
    await failNextRequest(page, '/api/reset');
    await button(page, 'Settings').click();
    const reset = button(page, 'Clear app data');
    await reset.click();
    page.once('dialog', dialog => dialog.accept());
    await reset.click();
    await expect(page.getByText('Unavailable /api/reset')).toBeVisible();
    await button(page, 'Close settings').click();
    await selected(page, 5);
    await expect(editor).toHaveValue(draft);
    await expect(page.locator('#workspace-stage')).toContainText(gazebo);
    expect((await dashboard(page)).todayTasks).toHaveLength(3);
  });

  test('successful reset discards stale dashboards even when refresh fails, then retries on Today', async ({ page }) => {
    await populate(page);
    await page.goto('/#vault');
    await selected(page, 5);
    await expect(page.locator('#workspace-stage')).toContainText(gazebo);
    const before = await dashboard(page);
    const delayed = Promise.withResolvers<void>();
    await page.route('**/api/dashboard', async route => {
      await delayed.promise;
      await route.fulfill({ json: before });
    }, { times: 1 });
    const pending = page.waitForRequest('**/api/dashboard');
    await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
    const stale = await pending;
    await failNextRequest(page, '/api/dashboard');
    await button(page, 'Settings').click();
    const reset = button(page, 'Clear app data');
    await reset.click();
    await reset.click();
    const retry = button(page, 'Retry');
    await expect(page.getByText('Unavailable /api/dashboard')).toBeVisible();
    await expect(retry).toBeVisible();
    await expect(page.locator('body')).not.toContainText(gazebo);
    await expect(page.locator('#workspace-stage')).toHaveCount(0);
    delayed.resolve();
    await (await stale.response())!.finished();
    await expect(page.locator('#workspace-stage')).toHaveCount(0);
    await retry.click();
    await selected(page, 0);
    await expect(page.locator('#workspace-stage')).toHaveCount(1);
    await expect(page.locator('.embla__slide')).toHaveCount(6);
    await expect(page.getByRole('tabpanel')).toBeInViewport();
    await expect(page.getByRole('tabpanel').getByText(/No tasks planned/)).toBeVisible();
    await expect(page.locator('body')).not.toContainText(gazebo);
    expectEmpty(await dashboard(page));
  });

  test('Escape closes Ask OS and both editors and returns focus', async ({ page }) => {
    await page.goto('/');
    const ask = button(page.getByRole('banner'), 'Ask OS');
    await ask.click();
    const prompt = page.getByRole('textbox', { name: 'Message' });
    await expect(prompt).toBeFocused();
    await enter(prompt, 'Capture review the demo log');
    await expect(page.getByRole('log')).toContainText('Captured “review the demo log” in Inbox.');
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(ask).toBeFocused();

    for (const [trigger, dialog] of [['Details', 'Add task'], ['Event', 'Add event']]) {
      const opener = button(page, trigger);
      await opener.click();
      await expect(page.getByRole('dialog', { name: dialog })).toBeVisible();
      await page.keyboard.press('Escape');
      await expect(page.getByRole('dialog')).toHaveCount(0);
      await expect(opener).toBeFocused();
    }
  });

  for (const [width, height] of [[375, 812], [390, 844], [768, 1024], [1024, 768], [1440, 900]]) {
    const mobile = width <= 768;
    test.describe(`${width}×${height}`, () => {
      test.use({ viewport: { width, height }, hasTouch: mobile, isMobile: mobile });
      test('all populated workspaces fit the viewport', async ({ page }) => {
        await populate(page);
        await page.goto('/');
        await expect(page.getByRole('checkbox', { name: habit })).toBeChecked();
        await expect(page.getByRole('tabpanel').getByText('Planned earlier', { exact: true })).toBeVisible();
        const dock = page.getByRole('navigation', { name: 'Workspace shortcuts' });
        if (mobile) {
          const targets = dock.getByRole('button');
          await expect(targets).toHaveCount(5);
          for (const item of await targets.all()) {
            await expect(item).toBeInViewport({ ratio: 1 });
            const box = (await item.boundingBox())!;
            expect(Math.min(box.width, box.height), await item.innerText()).toBeGreaterThanOrEqual(48);
          }
        }
        for (const [i, name] of names.entries()) {
          if (mobile && i >= 4) {
            await button(dock, 'More').click();
            await page.getByRole('dialog').getByRole('button', { name: new RegExp(name) }).click();
          } else if (mobile) await button(dock, name).click();
          else await tab(page, i).click();
          await checkLayout(page, name, width);
          if (width === 1440 && i === 0) await capture(page, 'today-os-desktop');
          if (width === 390 && i === 0) await capture(page, 'today-os-mobile');
          if (width === 390 && i === 2) await capture(page, 'homelab-mobile');
        }
      });
    });
  }

  test('reduced motion keeps workspace navigation and layout intact', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await populate(page);
    await page.goto('/');
    for (const i of [5, 2, 0]) {
      await tab(page, i).click();
      await selected(page, i);
      await checkLayout(page, names[i], 1440);
    }
  });
});

async function checkLayout(page: Page, name: string, width: number) {
  const panel = page.getByRole('tabpanel');
  await expect(panel.getByRole('heading', { name, level: 1, exact: true })).toBeVisible();
  if (name === 'Vault') await expect(panel.getByTestId('vault-active-path')).toBeVisible();
  if (name === 'Calendar') await expect(button(panel, 'Delete event Robotics team check-in')).toBeVisible();
  if (name === 'Home Lab') await expect(panel.getByRole('status').filter({ hasText: /^Responding$/ })).toBeVisible();
  await expect.poll(() => panel.evaluate(el => Math.round(el.getBoundingClientRect().left))).toBe(0);
  const size = await page.evaluate(async () => {
    await document.fonts.ready;
    return { inner: window.innerWidth, scroll: document.documentElement.scrollWidth };
  });
  expect.soft(size.inner, name).toBe(width);
  expect.soft(size.scroll, name).toBeLessThanOrEqual(size.inner);
}

async function populate(page: Page) {
  const { todayDate } = await dashboard(page);
  await post(page, 'tasks', {
    title: 'Review backup logs', projectSlug: 'homelab', plannedDate: addDaysYmd(todayDate, -1),
  });
  await post(page, 'tasks', {
    title: 'Trace breadth-first search', projectSlug: 'university',
    plannedDate: todayDate, deadlineDate: addDaysYmd(todayDate, 3),
  });
  const task = await post(page, 'tasks', {
    title: gazebo, projectSlug: 'cashew-s3', isFocus: true, nextStep: 'Check the cmd_vel watchdog timeout',
  });
  const path = 'tasks/' + task.id + '/subtasks';
  const first = await post(page, path, { title: 'Record velocity commands' });
  await post(page, path, { title: 'Measure stopping time' });
  await post(page, path + '/' + first.subtasks[0].id + '/toggle');
  const english = await post(page, 'habits', { title: habit });
  await post(page, 'habits/' + english.id + '/toggle');
  await post(page, 'calendar/events', {
    title: 'Robotics team check-in', projectSlug: 'cashew-s3', category: 'ACADEMIC',
    startAt: todayDate + 'T16:00', endAt: todayDate + 'T16:30',
  });
}
