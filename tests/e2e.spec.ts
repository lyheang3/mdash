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
  const { width, height } = page.viewportSize()!;
  await page.mouse.move(0, 0);
  await page.evaluate(async () => {
    window.scrollTo(0, 0);
    await document.fonts.ready;
  });
  await expect(page.locator('[aria-busy="true"]:visible, [data-motion]:visible[style*="opacity"], .toast')).toHaveCount(0);
  await page.screenshot({
    path: `qa/lifeos/${name}-${width}x${height}.png`,
    fullPage: width >= 769,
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
  expect(await page.content()).not.toMatch(/lopy/i);
  await capture(page, 'today-empty-desktop');
});

test.describe('Workspace', () => {
  test.beforeEach(async ({ page }) => {
    await post(page, 'reset');
  });

  test('quick capture, subtask credit, explicit completion and undo', async ({ page }) => {
    await page.goto('/');
    await enter(page.getByRole('textbox', { name: 'Quick capture' }), gazebo + ' /cashew-s3 @today');
    const row = page.getByRole('article').filter({ hasText: gazebo });
    await expect(row.getByRole('link', { name: '/cashew-s3' })).toBeVisible();
    const { todayDate, todayTasks } = await dashboard(page);
    expect(todayTasks).toMatchObject([{ title: gazebo, projectSlug: 'cashew-s3', plannedDate: todayDate }]);

    await row.locator('summary').click();
    for (const title of ['Log velocity commands', 'Verify the watchdog']) {
      await enter(row.getByRole('textbox', { name: 'Add subtask' }), title);
      await expect(row.getByRole('checkbox', { name: title })).toBeVisible();
    }
    const firstStep = row.getByRole('checkbox', { name: 'Log velocity commands' });
    await firstStep.click();
    await expect(firstStep).toBeChecked();
    await expect(row.locator('summary')).toHaveText('Subtasks · 1/2');
    const cell = page.getByRole('group', { name: 'Daily activity' }).locator('[aria-current="date"]');
    await expect(cell).toHaveAttribute('data-state', 'active');
    const partial = await dashboard(page);
    expect(partial.todayTasks).toMatchObject([{ id: todayTasks[0].id, status: 'planned', completedAt: null }]);
    expect(todayCell(partial)).toMatchObject({ state: 'active', totalPoints: 1, completedSubtasks: 1, completedTasks: 0 });

    await row.getByRole('checkbox', { name: 'Complete ' + gazebo }).click();
    await expect(row).toHaveCount(0);
    const done = await dashboard(page);
    expect(done.todayTasks).toEqual([]);
    expect(todayCell(done)).toMatchObject({ totalPoints: 2, completedTasks: 1 });
    await button(page, 'Undo').click();
    await expect(row.locator('summary')).toHaveText('Subtasks · 1/2');
    const restored = await dashboard(page);
    expect(restored.todayTasks).toEqual(partial.todayTasks);
    expect(restored.doneTasks).toEqual([]);
    expect(todayCell(restored)).toEqual(todayCell(partial));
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
    await page.getByText('Inbox · 1', { exact: true }).click();
    const { inboxTasks } = await dashboard(page);
    expect(inboxTasks).toMatchObject([{ title, plannedDate: null, deadlineDate }]);
    await button(page, 'Plan today').click();
    await expect(page.getByText('Inbox · 0', { exact: true })).toBeVisible();
    const planned = await dashboard(page);
    expect(planned.inboxTasks).toEqual([]);
    expect(planned.todayTasks).toMatchObject([{ id: inboxTasks[0].id, plannedDate: todayDate, deadlineDate }]);
  });

  test('focus timer survives reload and interruption keeps the exact resume note', async ({ page }) => {
    await post(page, 'tasks', { title: gazebo, plannedDate: (await dashboard(page)).todayDate });
    await page.goto('/');
    await button(page, 'Focus ' + gazebo).click();
    await expect(page.locator('.focus strong')).toHaveText(gazebo);
    await button(page, 'Start').click();
    await expect(page.locator('.timer output')).toHaveText(/^24:\d\d$/);
    const { startedAt } = (await dashboard(page)).focusTimer;
    expect(startedAt).toBeTruthy();
    await page.reload();
    await expect(button(page, 'Pause')).toBeVisible();
    const { focusTimer } = await dashboard(page);
    expect(focusTimer).toMatchObject({ running: true, startedAt });
    expect(focusTimer.elapsedSeconds).toBeGreaterThanOrEqual(1);

    const note = 'Check cmd_vel watchdog timeout';
    await button(page, 'Interrupt').click();
    await enter(page.getByRole('textbox', { name: 'Where to resume' }), note);
    await expect(button(page, 'Resume')).toBeVisible();
    await page.reload();
    const banner = page.locator('.panel').filter({ has: button(page, 'Resume') });
    await expect(banner.locator('p')).toHaveText(note);
    await expect(banner.locator('strong')).toHaveText(gazebo);
    expect((await dashboard(page)).focusTimer.running).toBe(false);
    await button(page, 'Resume').click();
    await expect(banner).toHaveCount(0);
    expect(await dashboard(page)).toMatchObject({ interruptedTask: null, focusTask: { title: gazebo, resumeNote: note } });
  });

  test('a completed habit contributes one point and persists with reflection', async ({ page }) => {
    await page.goto('/');
    await button(page, 'Add habit').click();
    await enter(page.getByRole('textbox', { name: 'Habit name' }), habit);
    const check = page.getByRole('checkbox', { name: habit });
    await check.click();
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
    await page.getByRole('navigation', { name: 'Workspace' }).getByRole('link', { name: '/university' }).click();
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
    await page.goto('/#projects/cashew-s3');
    const milestones = page.locator('.milestone');
    await expect(milestones.locator('.pill')).toHaveText([
      'Next', 'Next', 'Proposed', 'Proposed', 'Proposed', 'Proposed', 'Proposed', 'Proposed', 'Proposed',
    ]);
    const first = milestones.first();
    const title = await first.locator('strong').innerText();
    await button(first, 'Task').click();
    await expect(first.getByText('Added')).toBeVisible();
    await expect(page.getByRole('article').filter({ has: button(page, 'Focus ' + title) })).toBeVisible();
    expect((await dashboard(page)).inboxTasks).toMatchObject([{
      title, projectSlug: 'cashew-s3', completedAt: null, nextStep: await first.locator('p').innerText(),
    }]);
    await button(page, 'Close notification').click();
    await capture(page, 'projects-cashew-s3');
  });

  test('Calendar & Week persists and deletes a custom event', async ({ page }) => {
    await page.goto('/#projects');
    await button(page, 'Calendar & Week').click();
    await expect(page.getByRole('group', { name: 'Calendar view' })).toBeVisible();
    await button(page, 'Event').click();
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
    const table = page.getByRole('table');
    await expect(table.locator('thead th')).toHaveText(['Criterion', 'Weight', 'CX', '85', '83']);
    await expect(table.getByRole('row', { name: /Weighted total/ }).locator('strong'))
      .toHaveText(['84.5%', '93.0%', '95.3%']);
    const { decisionBracket } = await dashboard(page);
    expect(decisionBracket?.synthesizedRules.length).toBeGreaterThan(0);
    await expect(page.getByRole('listitem')).toHaveText(decisionBracket!.synthesizedRules);
    await capture(page, 'research-bracket');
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
    await page.getByRole('navigation', { name: 'Workspace' }).getByRole('link', { name: '/personal' }).click();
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
    const workspace = page.getByRole('navigation', { name: 'Workspace' });
    await populate(page);
    await page.goto('/');
    await expect(page.getByRole('heading', { name: 'Today', exact: true })).toBeVisible();
    expect(await page.content()).not.toContain(secret);
    expect(JSON.stringify(await dashboard(page))).not.toContain(secret);
    await workspace.getByRole('link', { name: 'Vault' }).click();
    const privateFile = page.getByTestId('vault-file-' + profile);
    await expect(privateFile.getByText('Private', { exact: true })).toBeVisible();
    await privateFile.click();
    await expect(activePath).toHaveText(profile);
    await expect(page.getByRole('region', { name: 'Markdown note' }).getByText('Private', { exact: true })).toBeVisible();
    await expect(preview).toContainText(secret);
    await workspace.getByRole('link', { name: 'Today' }).click();
    await expect(page.getByRole('heading', { name: 'Today', exact: true })).toBeVisible();
    expect(await page.locator('body').innerText()).not.toContain(secret);
    await expect(preview).toBeHidden();

    await workspace.getByRole('link', { name: 'Vault' }).click();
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
    await page.getByRole('link', { name: 'Settings', exact: true }).click();
    const reset = button(page, 'Clear app data');
    await reset.click();
    await expect(page.getByText('This cannot be undone. Clear all app data?')).toBeVisible();
    expect((await dashboard(page)).todayTasks).toEqual(before.todayTasks);
    await reset.click();
    await expect(page.getByText('App data cleared. Vault files preserved.')).toBeVisible();
    await expect(page.getByText(/No tasks planned/)).toBeVisible();
    const after = await dashboard(page);
    expectEmpty(after);
    expect(after.vaultFiles).toEqual(before.vaultFiles);
    const note = await page.request.get('/api/vault/file', { params: { path: normal } });
    expect(await note.json()).toMatchObject({ content: saved, visibility: 'normal' });
  });

  test('Escape closes Ask LifeOS, both editors and Appearance and returns focus', async ({ page }) => {
    await page.goto('/');
    const ask = button(page.getByRole('banner'), 'Ask LifeOS');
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
    const appearance = button(page, 'Appearance');
    await appearance.click();
    await button(page, 'Light').focus();
    await page.keyboard.press('Escape');
    await expect(appearance).toHaveAttribute('aria-expanded', 'false');
    await expect(appearance).toBeFocused();
  });

  test('Classic and Linear support both modes, Neon forces dark and restores the saved mode', async ({ page }) => {
    await populate(page);
    await page.goto('/');
    await expect(page.locator('.focus strong')).toHaveText(gazebo);
    const root = page.locator('html');
    async function palette(name: string, mode: string, color: string) {
      await expect(root).toHaveAttribute('data-palette', name);
      await expect(root).toHaveAttribute('data-mode', mode);
      await expect(root).toHaveCSS('background-color', color);
      await expect(root).toHaveCSS('font-family', name === 'neon' ? /monospace/ : /InterVariable/);
    }
    async function choose(name: string) {
      await button(page, 'Appearance').click();
      await button(page, name).click();
      await button(page, 'Appearance').click();
      await expect(button(page, 'Appearance')).toHaveAttribute('aria-expanded', 'false');
    }
    await palette('classic', 'dark', 'rgb(14, 15, 17)');
    await capture(page, 'today-desktop-classic-dark');
    await choose('Light');
    await palette('classic', 'light', 'rgb(250, 251, 252)');
    await capture(page, 'today-desktop-classic-light');
    await choose('Neon');
    await palette('neon', 'dark', 'rgb(2, 6, 4)');
    await capture(page, 'today-desktop-neon');
    await page.reload();
    await palette('neon', 'dark', 'rgb(2, 6, 4)');
    await choose('Classic');
    await palette('classic', 'light', 'rgb(250, 251, 252)');
    await choose('Linear');
    await palette('linear', 'light', 'rgb(255, 255, 255)');
    await capture(page, 'today-desktop-linear');
    await choose('Dark');
    await palette('linear', 'dark', 'rgb(12, 12, 12)');
    await choose('Neon');
    await choose('Classic');
    await palette('classic', 'dark', 'rgb(14, 15, 17)');
  });

  for (const [width, height] of [[375, 812], [390, 844], [768, 1024], [769, 1024], [1440, 900]]) {
    const mobile = width <= 768;
    test.describe(`${width}×${height}`, () => {
      test.use({ viewport: { width, height }, hasTouch: mobile, isMobile: mobile });
      test('populated pages fit the viewport across seven destinations', async ({ page }) => {
        await populate(page);
        const nav = page.getByRole('navigation', { name: mobile ? 'Shortcuts' : 'Workspace' });
        const link = (name: string) => nav.getByRole('link', { name, exact: true });
        async function fits(view: string) {
          await expect(page.locator('[aria-busy="true"]:visible')).toHaveCount(0);
          const size = await page.evaluate(async () => {
            await document.fonts.ready;
            return { inner: window.innerWidth, scroll: document.documentElement.scrollWidth };
          });
          expect.soft(size.inner, view).toBe(width);
          expect.soft(size.scroll, view).toBeLessThanOrEqual(width);
        }
        await page.goto('/');
        await expect(page.locator('.focus strong')).toHaveText(gazebo);
        await expect(page.getByRole('checkbox', { name: habit })).toBeChecked();
        await expect(page.getByText('Planned earlier', { exact: true })).toBeVisible();
        await expect(page.getByText('Subtasks · 1/2', { exact: true })).toBeVisible();
        await fits('Today');
        if (width < 400) {
          const shortcuts = nav.getByRole('link');
          await expect(shortcuts).toHaveCount(5);
          for (const item of await shortcuts.all()) {
            await expect(item).toBeInViewport({ ratio: 1 });
            const box = (await item.boundingBox())!;
            expect(Math.min(box.width, box.height), await item.innerText()).toBeGreaterThanOrEqual(44);
          }
          await capture(page, 'today-mobile');
        }

        await link('Projects').click();
        await expect(page.getByRole('heading', { name: 'CamTech courses' })).toBeVisible();
        await fits('/university');
        await page.getByRole('navigation', { name: 'Select project' }).getByRole('link', { name: '/cashew-s3' }).click();
        await expect(page.locator('.milestone').first()).toBeVisible();
        await fits('/cashew-s3');
        await button(page, 'Calendar & Week').click();
        await expect(button(page, 'Delete event Robotics team check-in')).toBeVisible();
        await fits('Calendar');
        if (width === 390) await capture(page, 'calendar-mobile');

        await link('Vault').click();
        await expect(page.getByTestId('vault-active-path')).toBeVisible();
        await fits('Vault');
        if (mobile) await link('More').click();
        else await page.getByRole('link', { name: 'Settings', exact: true }).click();
        await expect(page.getByRole('heading', { name: 'Settings' })).toBeVisible();
        await fits('Settings');
        await page.getByRole('link', { name: 'System & research' }).click();
        await expect(page.getByRole('table')).toBeVisible();
        await fits('Research');
      });
    });
  }
});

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
