import { expect, test, type Page } from '@playwright/test'

async function planned(page: Page) {
  await page.goto('/')
  await page.getByRole('button', { name: 'Составить график' }).click()
  await expect(page.getByRole('heading', { name: /Ищем|Собираем|Ждём/ })).toBeVisible()
  await expect(page.getByText('Все смены закрыты')).toBeVisible({ timeout: 90_000 })
}

test('the roster is made, published, and repaired after an illness', async ({ page }) => {
  test.setTimeout(180_000)
  await planned(page)
  await expect(page.getByText('Правила отдыха соблюдены')).toBeVisible()
  await expect(page.getByText(/меньше \d+ не бывает/)).toBeVisible()
  await page.getByRole('button', { name: 'Опубликовать' }).click()
  await expect(page.getByRole('button', { name: 'Опубликован', exact: true })).toBeDisabled()

  // Somebody with work in the next days gets ill.
  await page.getByRole('button', { name: /^Мария Кольцова, .*: (день|ночь)/ }).first().click()
  await page.getByRole('button', { name: 'Заболел' }).click()
  await expect(page.getByText(/Не хватает людей|нет старшей/).first()).toBeAttached()
  await page.getByRole('button', { name: 'Закрыть дыры, меняя поменьше' }).click()
  await expect(page.getByText('Все смены закрыты')).toBeVisible({ timeout: 90_000 })
  await expect(page.getByText('Правила отдыха соблюдены')).toBeVisible()
  expect(await page.locator('.cell.changed').count()).toBeLessThan(40) // of 700

  // Everything is on the server.
  const cells = await page.locator('.cell').allInnerTexts()
  await page.reload()
  await expect(page.locator('.cell').first()).toBeVisible()
  expect(await page.locator('.cell').allInnerTexts()).toEqual(cells)
})

test('by hand: rules are checked at once, advice and undo work', async ({ page }) => {
  await page.goto('/')
  const cell = (n: number) => page.locator(`[data-cell="n9:${n}"]`)
  await cell(2).focus()
  await page.keyboard.press('KeyN')
  await expect(cell(2)).toHaveText('Н')
  await page.keyboard.press('ArrowRight')
  await expect(cell(3)).toBeFocused()
  await page.keyboard.press('KeyD')
  await expect(page.getByText('Нарушений правил: 1')).toBeVisible()
  await cell(3).click()
  await expect(page.getByText('дневная смена сразу после ночной')).toBeVisible()
  await page.getByRole('button', { name: 'Отменить' }).click()
  await expect(cell(3)).toHaveText('')

  await page.getByRole('button', { name: /днём|день: 0 из/ }).first().click()
  await expect(page.getByRole('heading', { name: 'Кто может выйти' })).toBeVisible()
  await page.getByRole('button', { name: 'Поставить' }).first().click()
  await expect(page.getByText(/Врачей 1, нужно/)).toBeVisible()
})

test('two windows: the old one does not overwrite the new one', async ({ page, context }) => {
  await page.goto('/')
  await expect(page).toHaveURL(/\/d\//)
  const other = await context.newPage()
  await other.goto(page.url())
  await other.locator('[data-cell="n9:5"]').focus()
  await other.keyboard.press('KeyD')
  await expect(other.locator('[data-cell="n9:5"]')).toHaveText('Д')
  await page.locator('[data-cell="n10:5"]').focus()
  await page.keyboard.press('KeyN')
  await expect(page.getByRole('alert')).toContainText('изменили в другом окне')
  await expect(page.locator('[data-cell="n9:5"]')).toHaveText('Д')
  await expect(page.locator('[data-cell="n10:5"]')).toHaveText('')
})

test('phone: only the table scrolls; the theme is kept', async ({ browser }) => {
  const page = await (await browser.newContext({ viewport: { width: 360, height: 740 }, colorScheme: 'light' })).newPage()
  await page.goto('/')
  await page.locator('[data-cell="n9:1"]').click()
  await expect(page.locator('app-panel')).toBeInViewport()
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360)
  await page.getByRole('button', { name: 'Закрыть', exact: true }).click()
  await page.getByRole('button', { name: 'Тёмная тема' }).click()
  await page.reload()
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark')
})

test('a wrong link says so', async ({ page }) => {
  await page.goto('/d/nothing')
  await expect(page.getByRole('alert')).toContainText('Такого отделения нет')
  await page.getByRole('button', { name: 'Открыть новое отделение' }).click()
  await expect(page.getByRole('heading', { name: 'Кардиология' })).toBeVisible()
})
