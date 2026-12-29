import { expect, test as base, type Page } from '@playwright/test'

/** Every page must work without errors, failed requests and strangers. */
const test = base.extend<{ quiet: void }>({
  quiet: [async ({ context }, use) => {
    const trouble: string[] = []
    context.on('weberror', (e) => trouble.push(e.error().message))
    context.on('console', (m) => m.type() === 'error' && trouble.push(m.text()))
    context.on('requestfailed', (r) => trouble.push(`${r.url()} ${r.failure()?.errorText}`))
    context.on('request', (r) => /^(blob|data):|127\.0\.0\.1/.test(r.url()) || trouble.push(`a stranger: ${r.url()}`))
    context.on('response', (r) => r.status() >= 400 && r.request().resourceType() !== 'document' && trouble.push(`${r.status()} ${r.url()}`))
    await use()
    // A link to a department is answered by 404.html, and a page may be closed while Python is loading.
    expect(trouble.filter((t) => !/404 \(Not Found\)|ERR_ABORTED/.test(t))).toEqual([])
  }, { auto: true }],
})

const cell = (page: Page, who: string, day: number) => page.locator(`[data-cell="${who}:${day}"]`)
async function put(page: Page, who: string, day: number, key: 'KeyD' | 'KeyN') {
  await cell(page, who, day).focus()
  await page.keyboard.press(key)
  await expect(cell(page, who, day)).toHaveText(key === 'KeyD' ? 'Д' : 'Н', { timeout: 30_000 })
}

test('the roster is made in the browser, published, repaired, and is there after a reload', async ({ page }) => {
  test.setTimeout(240_000)
  await page.goto('/smena/')
  await page.getByRole('button', { name: 'Составить график' }).click()
  await expect(page.getByRole('heading', { name: 'Ищем удачные месяцы для каждого' })).toBeVisible({ timeout: 60_000 })
  await expect(page.getByText('Все смены закрыты')).toBeVisible({ timeout: 90_000 })
  await expect(page.getByText('Правила отдыха соблюдены')).toBeVisible()
  await expect(page.getByText(/меньше \d+ не бывает/)).toBeVisible()
  await page.getByRole('button', { name: 'Опубликовать' }).click()
  await page.getByRole('button', { name: /^Мария Кольцова, .*: (день|ночь)/ }).first().click()
  await page.getByRole('button', { name: 'Заболел' }).click()
  await page.getByRole('button', { name: 'Закрыть дыры, меняя поменьше' }).click()
  await expect(page.getByText('Все смены закрыты')).toBeVisible({ timeout: 90_000 })
  await expect(page.getByText('Правила отдыха соблюдены')).toBeVisible()
  const cells = await page.locator('.cell').allInnerTexts()
  await page.reload()
  await expect(page.locator('.cell').first()).toBeVisible()
  expect(await page.locator('.cell').allInnerTexts()).toEqual(cells)
  await page.getByRole('button', { name: 'Отменить', exact: true }).click()
  await expect(page.getByText(/Не хватает людей|Смен без старшей/).first()).toBeVisible({ timeout: 30_000 })
})

test('the first screen does not wait for Python, and an early edit is not lost', async ({ page, context }) => {
  let free = () => {}
  const gate = new Promise<void>((go) => (free = go))
  await context.route(/python_stdlib/, async (r) => (await gate, r.continue()))
  await page.goto('/smena/')
  await cell(page, 'n9', 3).focus()
  await page.keyboard.press('KeyD')
  await expect(page.getByText(/Загружаем Python в ваш браузер: \d+ %/)).toBeVisible()
  free()
  await expect(cell(page, 'n9', 3)).toHaveText('Д', { timeout: 30_000 })
  await expect(page.getByText(/Загружаем/)).toHaveCount(0)
})

test('closed before Python came: the department is still there', async ({ page, context }) => {
  await context.route(/python_stdlib/, () => {}) // never
  await page.goto('/smena/')
  await expect(page).toHaveURL(/\/smena\/d\/[\w-]{12}$/)
  await context.unrouteAll({ behavior: 'ignoreErrors' })
  await page.reload()
  await put(page, 'n9', 3, 'KeyD')
})

test('a calculation is stopped at once and changes nothing', async ({ page }) => {
  await page.goto('/smena/')
  await page.getByRole('button', { name: 'Составить график' }).click()
  await expect(page.getByText(/Проверено \d+ вариантов/)).toBeVisible({ timeout: 60_000 })
  await page.getByRole('button', { name: 'Остановить' }).click()
  await expect(page.getByText('График пуст')).toBeVisible({ timeout: 2000 })
  await put(page, 'n9', 3, 'KeyD')
})

test('the staff see the published roster by their link in this browser', async ({ page, context }) => {
  await page.goto('/smena/')
  await put(page, 'n9', 3, 'KeyD')
  await page.getByRole('button', { name: 'Опубликовать' }).click()
  await page.getByRole('button', { name: 'Показать сотрудникам' }).click()
  await expect(page.getByText('ссылка откроется только в этом браузере')).toBeVisible()
  const field = page.getByRole('textbox', { name: 'Ссылка' })
  await expect(field).toHaveValue(/\/smena\/v\/[\w-]{16}$/)

  const staff = await context.newPage()
  const asked: string[] = []
  staff.on('request', (r) => asked.push(r.url()))
  await staff.goto(await field.inputValue())
  await expect(cell(staff, 'n9', 3)).toHaveText('Д', { timeout: 30_000 })
  await expect(staff.getByRole('button', { name: /Составить|Опубликовать/ })).toHaveCount(0)
  await cell(staff, 'n9', 3).click()
  const saved = staff.waitForEvent('download')
  await staff.getByRole('link', { name: 'Смены в календарь телефона' }).click()
  expect((await saved).suggestedFilename()).toBe('smena.ics')
  expect(asked.filter((u) => u.includes('scipy'))).toEqual([]) // they do not need the calculation

  await page.getByRole('button', { name: 'Сменить её' }).click()
  await expect(page.getByText('старая больше не открывается')).toBeVisible()
  await staff.reload()
  await expect(staff.getByRole('alert')).toContainText('Такого отделения нет в этом браузере', { timeout: 30_000 })
})

test('two windows: the old one does not overwrite the new one', async ({ page, context }) => {
  await page.goto('/smena/')
  await put(page, 'n9', 2, 'KeyD')
  const other = await context.newPage()
  await other.goto(page.url())
  await put(other, 'n9', 5, 'KeyD')
  await cell(page, 'n10', 5).focus()
  await page.keyboard.press('KeyN')
  await expect(page.getByRole('alert')).toContainText('изменили в другом окне')
  await expect(cell(page, 'n9', 5)).toHaveText('Д')
  await expect(cell(page, 'n10', 5)).toHaveText('')
})

test('advice, a table for Excel, one sheet of paper', async ({ page }) => {
  await page.goto('/smena/')
  await put(page, 'n9', 3, 'KeyN')
  await page.getByRole('button', { name: /днём|день: 0 из/ }).first().click()
  await expect(page.getByRole('heading', { name: 'Кто может выйти' })).toBeVisible()
  await page.getByRole('button', { name: 'Поставить' }).first().click()
  await expect(page.getByText(/Врачей 1, нужно/)).toBeVisible()
  await page.keyboard.press('Escape')
  const saved = page.waitForEvent('download')
  await page.getByRole('link', { name: 'Таблица для Excel' }).click()
  expect((await saved).suggestedFilename()).toMatch(/^smena-20\d\d-\d\d\.csv$/)
  const pdf = (await page.pdf({ preferCSSPageSize: true })).toString('latin1')
  expect(pdf.match(/\/Type\s*\/Page\b/g)).toHaveLength(1)
})

test('works in a frame of the portfolio', async ({ page }) => {
  await page.goto('/frame')
  const frame = page.frameLocator('iframe')
  await frame.locator('[data-cell="n9:3"]').click()
  await frame.getByRole('button', { name: 'день', exact: true }).first().click()
  await expect(frame.locator('[data-cell="n9:3"]')).toHaveText('Д', { timeout: 30_000 })
  await expect(frame.getByRole('link', { name: 'Все проекты' })).toHaveAttribute('target', '_top')
})

for (const colorScheme of ['light', 'dark'] as const) {
  test.describe(colorScheme, () => {
    test.use({ colorScheme })
    test('fits every screen', async ({ page }) => {
      await page.goto('/smena/')
      await expect(page.locator('.cell').first()).toBeAttached()
      for (const [width, height] of [[320, 640], [390, 844], [1280, 800]] as const) {
        await page.setViewportSize({ width, height })
        await expect(page.getByText('Работает в вашем браузере, без сервера')).toBeVisible()
        expect(await page.evaluate(() => document.documentElement.scrollWidth), `${width}`).toBeLessThanOrEqual(width)
      }
    })
  })
}

base('a wrong link says so; without Python the page tries again', async ({ page }) => {
  await page.goto('/smena/d/nothing')
  await expect(page.getByRole('alert')).toContainText('Такого отделения нет в этом браузере', { timeout: 30_000 })
  await page.context().route(/python_stdlib/, (r) => r.abort())
  await page.goto('/smena/')
  await expect(page.locator('.cell').first()).toBeVisible()
  await expect(page.getByText('Не удалось загрузить Python')).toBeVisible({ timeout: 30_000 })
  await page.context().unrouteAll()
  await page.getByRole('button', { name: 'Попробовать ещё раз' }).click()
  await put(page, 'n9', 3, 'KeyD')
})
