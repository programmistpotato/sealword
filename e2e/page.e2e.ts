import { expect, test, type Page } from '@playwright/test';

const LETTER = 'Hello, my name is Nora Lindberg. Call me on +49 221 4710 512 or write to nora@example.com. Regards, Nora';
const SAFE = 'Hello, my name is [Person 1]. Call me on [Phone 1] or write to [Email 1]. Regards, [Person 1 first name]';

/** Keeps the clipboard inside the page, because every browser guards the real one differently. */
async function open(page: Page) {
  await page.addInitScript(() => {
    const w = window as unknown as { copied: string };
    Object.defineProperty(navigator, 'clipboard', { value: { readText: async () => '', writeText: async (t: string) => void (w.copied = t) } });
  });
  await page.goto('./');
  await expect(page.locator('#status')).toHaveText(/^Example, \d+ details hidden$/);
}
const copied = (page: Page) => page.evaluate(() => (window as unknown as { copied: string }).copied);

async function paste(page: Page, button: string, box: string, value: string) {
  await page.getByRole('button', { name: button }).click();
  await page.locator(box).fill(value);
}

test('hides a letter and puts the details back in the answer', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await open(page);

  await paste(page, 'Paste your own text', '#input', LETTER);
  await page.getByRole('button', { name: 'Hide details' }).click();
  await expect(page.locator('#status')).toHaveText('4 details hidden');
  await page.getByRole('button', { name: 'Copy safe text' }).click();
  expect(await copied(page)).toBe(SAFE);

  await paste(page, 'Paste an answer', '#ainput', 'Dear [Person 1], we will call [Phone 1].');
  await page.getByRole('button', { name: 'Put details back' }).click();
  await expect(page.locator('#astatus')).toHaveText('Details are back');
  await page.getByRole('button', { name: 'Copy answer' }).click();
  expect(await copied(page)).toBe('Dear Nora Lindberg, we will call +49 221 4710 512.');
  expect(errors).toEqual([]);
});

test('asks before closing while an answer is still on its way', async ({ page, isMobile }) => {
  test.skip(isMobile, 'phones close tabs without asking');
  const asked = async () => {
    let seen = false;
    const listen = (d: import('@playwright/test').Dialog) => { seen = d.type() === 'beforeunload'; void d.dismiss(); };
    page.on('dialog', listen);
    await page.close({ runBeforeUnload: true });
    await new Promise((r) => setTimeout(r, 700));
    page.off('dialog', listen);
    return seen;
  };
  await open(page);
  await paste(page, 'Paste your own text', '#input', LETTER);
  await page.getByRole('button', { name: 'Hide details' }).click();
  await page.getByRole('button', { name: 'Copy safe text' }).click();
  expect(await asked()).toBe(true);
  await paste(page, 'Paste an answer', '#ainput', 'Dear [Person 1]');
  await page.getByRole('button', { name: 'Put details back' }).click();
  await expect(page.locator('#astatus')).toHaveText('Details are back');
  expect(await asked()).toBe(false);
  expect(page.isClosed()).toBe(true);
});

test('talks to no other address', async ({ page, baseURL }) => {
  const away: string[] = [];
  page.on('request', (r) => { if (!/^(data|blob):/.test(r.url()) && !r.url().startsWith(baseURL!)) away.push(r.url()); });
  await open(page);
  // the security policy must stop the page even if it tried
  const blocked = await page.evaluate(() => fetch('http://localhost:4173/favicon.svg').then(() => false, () => true));
  expect(blocked).toBe(true);
  expect(away.filter((u) => !u.startsWith('http://localhost:4173/'))).toEqual([]);
});

test('works without WebGL', async ({ page }) => {
  await page.addInitScript(() => {
    const real = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, kind: string, ...rest: unknown[]) {
      return kind === 'webgl2' ? null : (real as (...a: unknown[]) => unknown).call(this, kind, ...rest);
    } as typeof real;
  });
  await open(page);
  await expect(page.locator('html')).toHaveClass(/no-gl/);
  await page.getByRole('button', { name: 'Copy safe text' }).click();
  expect(await copied(page)).toContain('My name is [Person 1]');
});

test('opens a text file dropped anywhere and says no to others', async ({ page }) => {
  const drop = (name: string, type: string, body: string) => page.evaluate(([name, type, body]) => {
    const dataTransfer = new DataTransfer();
    dataTransfer.items.add(new File([body], name, { type }));
    // the heading is outside the sheets
    return !document.querySelector('h1')!.dispatchEvent(new DragEvent('drop', { dataTransfer, bubbles: true, cancelable: true }));
  }, [name, type, body]);
  await open(page);
  expect(await drop('photo.png', 'image/png', 'x')).toBe(true);
  await expect(page.locator('#status')).toHaveText('Only text files can be opened');
  expect(await drop('letter.txt', 'text/plain', LETTER)).toBe(true);
  await expect(page.locator('#status')).toHaveText('4 details hidden');
  expect(await drop('answer.txt', 'text/plain', 'Dear [Person 1]')).toBe(true);
  await expect(page.locator('#astatus')).toHaveText('Details are back');
  await expect(page.locator('#answer')).toContainText('Nora Lindberg');
});

test('shows a detail and leaves it visible with the keyboard alone', async ({ page }) => {
  await open(page);
  const email = page.getByRole('button', { name: 'Email 1, hidden. Open to see it.' });
  await email.focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('dialog')).toContainText('marta.keller@example.com');
  await page.keyboard.press('Enter');
  await expect(email).toHaveCount(0);
  await expect(page.locator('#text')).toContainText('marta.keller@example.com');
});
