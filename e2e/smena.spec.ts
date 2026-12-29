import { expect, test, type Page } from '@playwright/test'

async function planned(page: Page) {
  await page.goto('/')
  await page.getByRole('button', { name: 'Составить график' }).click()
  await expect(page.getByRole('heading', { name: /Ищем|Собираем|Ждём/ })).toBeVisible()
  await expect(page.getByText('Все смены закрыты')).toBeVisible({ timeout: 90_000 })
}

test('the roster is made, published, and repaired after an illness', async ({ page }) => {
  test.setTimeout(260_000)
  await planned(page)
  await expect(page.getByText('Правила отдыха соблюдены')).toBeVisible()
  await expect(page.getByText(/меньше \d+ не бывает/)).toBeVisible()
  await straight(page)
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

  // The next month goes on from here: after a night on the last day nobody works in the morning.
  await page.getByRole('button', { name: 'Опубликовать' }).click()
  await page.getByRole('button', { name: 'Следующий месяц' }).click()
  await expect(page.getByText('График пуст')).toContainText('Бледным показан конец прошлого месяца')
  const tired = page.locator('tr', { has: page.locator('td.past').nth(2).locator('.s2') })
  const n = await tired.count()
  expect(n).toBeGreaterThan(0)
  await tired.first().locator('.cell').first().focus()
  await page.keyboard.press('KeyD')
  await expect(page.getByText(/Нарушений правил: [1-9]/)).toBeVisible() // often it breaks more than one
  await page.getByRole('button', { name: 'Отменить' }).click()
  await page.getByRole('button', { name: 'Составить график' }).click()
  await expect(page.getByText('Правила отдыха соблюдены')).toBeVisible({ timeout: 90_000 })
  for (const first of await tired.evaluateAll((rows) => rows.map((r) => r.querySelector('.cell')!.textContent))) expect(first).not.toBe('Д')
  await straight(page)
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

  // Fast typing: no key is lost, even when the server is slow.
  await page.route('**/edit', async (r) => { await new Promise((ok) => setTimeout(ok, 400)); await r.continue() })
  await cell(10).focus()
  for (const key of ['KeyD', 'ArrowRight', 'KeyD', 'ArrowRight', 'KeyN']) await page.keyboard.press(key)
  for (const [n, letter] of [[10, 'Д'], [11, 'Д'], [12, 'Н']] as const) await expect(cell(n)).toHaveText(letter)
  await page.unroute('**/edit')

  await page.getByRole('button', { name: /днём|день: 0 из/ }).first().click()
  await expect(page.getByRole('heading', { name: 'Кто может выйти' })).toBeVisible()
  await page.getByRole('button', { name: 'Поставить' }).first().click()
  await expect(page.getByText(/Врачей 1, нужно/)).toBeVisible()
})

test('two people exchange their shifts', async ({ page }) => {
  await page.goto('/')
  const cell = (who: string, n: number) => page.locator(`[data-cell="${who}:${n}"]`)
  for (const [who, n, key, letter] of [['n9', 3, 'KeyD', 'Д'], ['n10', 9, 'KeyN', 'Н']] as const) {
    await cell(who, n).focus()
    await page.keyboard.press(key)
    await expect(cell(who, n)).toHaveText(letter)
  }
  await cell('n9', 3).click()
  await expect(page.getByRole('heading', { name: 'С кем поменяться сменой' })).toBeVisible()
  await page.getByRole('button', { name: /^Поменять: / }).click()
  await expect(cell('n9', 9)).toHaveText('Н')
  await expect(cell('n10', 3)).toHaveText('Д')
  await expect(cell('n9', 3)).toHaveText('')
  await expect(cell('n10', 9)).toHaveText('')
  await expect(page.getByRole('heading', { name: 'С кем поменяться сменой' })).toBeHidden()
  await page.getByRole('button', { name: 'Отменить', exact: true }).click()
  await expect(cell('n9', 3)).toHaveText('Д')
})

test('the staff look by their own link and change nothing', async ({ page, browser }) => {
  await page.goto('/')
  const mine = page.locator('[data-cell="n9:3"]')
  await mine.focus()
  await page.keyboard.press('KeyD')
  await expect(mine).toHaveText('Д')
  await expect(page.getByRole('button', { name: 'Показать сотрудникам' })).toHaveCount(0)
  await page.getByRole('button', { name: 'Опубликовать' }).click()
  await page.getByRole('button', { name: 'Показать сотрудникам' }).click()
  const field = page.getByRole('textbox', { name: 'Ссылка' })
  await expect(field).toHaveValue(/\/v\/[\w-]{16}$/)
  const link = await field.inputValue()

  const staff = await (await browser.newContext({ viewport: { width: 360, height: 740 } })).newPage()
  const writes: string[] = []
  staff.on('request', (r) => { if (r.method() !== 'GET') writes.push(r.url()) })
  await staff.goto(link)
  await staff.getByRole('button', { name: 'Весь месяц' }).click()
  const seen = staff.locator('[data-cell="n9:3"]')
  await expect(seen).toHaveText('Д')
  await seen.focus()
  await staff.keyboard.press('KeyN')
  await seen.click()
  await expect(staff.locator('app-panel')).toContainText('12 при норме')
  const calendar = staff.getByRole('link', { name: 'Смены в календарь телефона' })
  expect((await staff.request.get((await calendar.getAttribute('href'))!)).ok()).toBe(true)
  await expect(staff.getByRole('button', { name: /Заболел|Поменять|Составить|Опубликовать|Очистить|Отменить/ })).toHaveCount(0)
  await expect(seen).toHaveText('Д')
  expect(writes).toEqual([])
  expect(await staff.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360)

  await page.getByRole('button', { name: 'Сменить её' }).click()
  await expect(field).not.toHaveValue(link)
  await staff.reload()
  await expect(staff.getByRole('alert')).toContainText('ссылку сменили')
  await staff.goto(await field.inputValue())
  await expect(staff.locator('app-days')).toBeVisible()
})

test('the month is printed on one sheet and goes to Excel', async ({ page }) => {
  await page.goto('/')
  await page.locator('[data-cell="n9:3"]').focus()
  await page.keyboard.press('KeyN')
  const link = page.getByRole('link', { name: 'Таблица для Excel' })
  const saved = page.waitForEvent('download')
  await link.click()
  expect((await saved).suggestedFilename()).toMatch(/^smena-20\d\d-\d\d\.csv$/)

  for (const width of [1280, 390]) {
    await page.setViewportSize({ width, height: 800 })
    const pdf = (await page.pdf({ preferCSSPageSize: true })).toString('latin1')
    expect(pdf.match(/\/Type\s*\/Page\b/g), `${width}`).toHaveLength(1)
  }
  await page.emulateMedia({ media: 'print' })
  await page.setViewportSize({ width: 1062, height: 733 }) // A4 without the margins
  await expect(page.getByRole('button', { name: 'Составить заново' })).toBeHidden()
  for (const secret of ['болеет', 'просьба выполнена', 'Просьбы']) await expect(page.getByText(secret, { exact: true })).toBeHidden()
  await expect(page.locator('[data-cell="n9:30"], [data-cell="n9:27"]').last()).toBeInViewport({ ratio: 1 })
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(1062)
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
  await expect(page.locator('app-days')).toBeVisible()
  await page.getByRole('button', { name: 'Весь месяц' }).click()
  await page.locator('[data-cell="n9:1"]').click()
  await expect(page.locator('app-panel')).toBeInViewport()
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360)
  await page.getByRole('button', { name: 'Закрыть', exact: true }).click()
  await page.getByRole('switch', { name: 'Тёмная тема' }).click()
  await page.reload()
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark')
})

test('a wrong link says so', async ({ page }) => {
  await page.goto('/d/nothing')
  await expect(page.getByRole('alert')).toContainText('Такого отделения нет')
  await page.getByRole('button', { name: 'Открыть новое отделение' }).click()
  await expect(page.getByRole('heading', { name: 'Кардиология' })).toBeVisible()
})

const sizes = [[320, 640], [390, 844], [844, 390], [768, 1024], [1024, 768], [1280, 720], [1440, 900], [1920, 1080], [2560, 1440]] as const

/** Cells of a row stand on one line and have one size, on every screen; days are not cut off. */
async function straight(page: Page) {
  await expect(page.locator('table.arrive')).toHaveCount(0) // the cells have landed
  const before = page.viewportSize()!
  for (const [width, height] of sizes) {
    await page.setViewportSize({ width, height })
    if (width < 700) await page.getByRole('button', { name: 'Весь месяц' }).click()
    for (const open of [false, true]) {
      if (open) {
        await page.locator('[data-cell="n9:0"]').click()
        await expect(page.locator('app-panel')).toBeVisible()
      }
      const bad = await page.evaluate((side) => {
        const out: string[] = []
        for (const row of document.querySelectorAll('tbody tr:not(.group)')) {
          // Places in the layout: the cell under the mouse is drawn bigger on purpose.
          const boxes = [...row.querySelectorAll<HTMLElement>('td > button')].map((b) => ({ top: b.offsetTop, width: b.offsetWidth }))
          if (new Set(boxes.map((b) => b.top)).size !== 1) out.push(`crooked: ${row.textContent!.slice(0, 20)}`)
          if (Math.max(...boxes.map((b) => b.width)) - Math.min(...boxes.map((b) => b.width)) > 1) out.push('different widths')
        }
        if (document.documentElement.scrollWidth > innerWidth) out.push(`the page is ${document.documentElement.scrollWidth} wide`)
        const last = [...document.querySelectorAll('tbody tr:nth-child(2) td > button')].at(-1)!.getBoundingClientRect()
        const edge = side ? document.querySelector('app-panel')!.getBoundingClientRect().left : innerWidth
        if (innerWidth >= 1280 && last.right > edge) out.push('the last day is cut off')
        return out
      }, open)
      expect(bad, `${width}x${height}${open ? ' with the panel' : ''}`).toEqual([])
    }
    await page.keyboard.press('Escape')
    await expect(page.locator('app-panel')).toHaveCount(0)
  }
  await page.setViewportSize(before)
}

test('a tap beside the open panel only closes it', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/')
  await page.getByRole('button', { name: 'Весь месяц' }).click()
  await page.locator('[data-cell="d1:1"]').click()
  await expect(page.locator('app-panel')).toBeVisible()
  const main = (await page.getByRole('button', { name: 'Составить график' }).boundingBox())!
  await page.mouse.click(main.x + 20, Math.max(5, main.y + 10))
  await expect(page.locator('app-panel')).toHaveCount(0)
  await expect(page.locator('app-progress')).toHaveCount(0)
})
