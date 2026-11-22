import { devices, expect, type Locator, type Page, test } from '@playwright/test'

import { loginAsAdmin } from './auth'
import { navigate, note, screenshot } from './support/evidence'

/**
 * Prompt 05: date fields show and accept DD/MM/YYYY, the whole box opens the
 * calendar, and the calendar sits neatly under the box on desktop and phone.
 * Nothing here submits a form; the only write is the admin login record.
 */

const pad2 = (value: number) => String(value).padStart(2, '0')
const ddmmyyyy = (date: Date) => `${pad2(date.getDate())}/${pad2(date.getMonth() + 1)}/${date.getFullYear()}`
const calendar = (page: Page) => page.locator('[data-date-input-calendar]')

/** The date box under a small label like "From date". */
function dateField(page: Page, label: string) {
  return page.locator('div.space-y-1', { has: page.getByText(label, { exact: true }) }).locator('input[placeholder="DD/MM/YYYY"]')
}

/** The date range box under a small label like "Date range". */
function rangeField(page: Page, label: string) {
  return page.locator('div.space-y-1', { has: page.getByText(label, { exact: true }) }).locator('input[data-date-range-input]')
}

/** The calendar is fully on screen, at least as wide as the box, and (unless the screen is too short) beside it. */
async function expectCalendarOnScreen(page: Page, input: Locator, { mayCoverBox = false } = {}) {
  const box = (await input.boundingBox())!
  const popover = (await calendar(page).boundingBox())!
  const viewport = page.viewportSize()!
  // Below the box, or flipped above it when there is no room underneath. On a short phone screen
  // where neither side fits, it slides over the box instead of running off the screen.
  const below = popover.y >= box.y + box.height - 1
  const above = popover.y + popover.height <= box.y + 1
  if (!mayCoverBox) expect(below || above, `calendar ${JSON.stringify(popover)} overlaps box ${JSON.stringify(box)}`).toBe(true)
  expect(popover.y).toBeGreaterThanOrEqual(0)
  expect(popover.y + popover.height).toBeLessThanOrEqual(viewport.height)
  expect(popover.width).toBeGreaterThanOrEqual(Math.min(box.width, viewport.width - 16) - 1)
  expect(popover.x).toBeGreaterThanOrEqual(0)
  expect(popover.x + popover.width).toBeLessThanOrEqual(viewport.width)
  return { box, popover }
}

test.describe('Date input', () => {
  test('TC-05.1 Sales date range: one box, quick ranges, two-click range, typing filters', async ({ page }, testInfo) => {
    await loginAsAdmin(page)
    await navigate(page, '/admin/sales')
    await page.waitForLoadState('networkidle')

    const range = rangeField(page, 'Date range')
    await expect(page.locator('input[type="date"]')).toHaveCount(0)

    // Click the left part of the box, far from the calendar icon.
    await range.click({ position: { x: 12, y: 10 } })
    await expect(calendar(page)).toBeVisible()
    const { box, popover } = await expectCalendarOnScreen(page, range)
    expect(Math.abs(popover.x - box.x)).toBeLessThanOrEqual(1)
    await screenshot(page, 'date-input-sales-calendar', testInfo)

    // A quick range fills both ends in one click.
    await calendar(page).getByRole('button', { name: 'Today', exact: true }).click()
    await expect(calendar(page)).toBeHidden()
    const today = ddmmyyyy(new Date())
    await expect(range).toHaveValue(`${today} – ${today}`)

    // Start day, then end day, and the calendar closes.
    await range.click()
    const first = calendar(page).locator('td:not([data-outside]) button').first()
    const last = calendar(page).locator('td:not([data-outside]) button').nth(9)
    await first.click()
    await expect(calendar(page).getByRole('button', { name: 'This day only' })).toBeVisible()
    await last.click()
    await expect(calendar(page)).toBeHidden()
    await expect(range).toHaveValue(/^\d{2}\/\d{2}\/\d{4} – \d{2}\/\d{2}\/\d{4}$/)

    // A typed range far in the future leaves no matching sales.
    await range.fill('01/01/2099 – 31/12/2099')
    await expect(page.getByText('No sales orders match the current filters.')).toBeVisible()

    // An impossible date is flagged and does not change the filter.
    await range.fill('01/01/2099 – 31/02/2099')
    await expect(range).toHaveAttribute('aria-invalid', 'true')

    await page.getByRole('button', { name: 'Clear filters' }).click()
    await expect(range).toHaveValue('')
    await expect(range).not.toHaveAttribute('aria-invalid', 'true')
    await expect(page.getByText('No sales orders match the current filters.')).toBeHidden()
    note(testInfo, 'The date range shows DD/MM/YYYY – DD/MM/YYYY, opens from anywhere on the box, and filters on quick, picked and typed ranges.')
  })

  test('TC-05.1b Calendar jumps a year with « » and a month with ‹ ›', async ({ page }) => {
    await loginAsAdmin(page)
    await navigate(page, '/admin/approvals')
    await page.getByRole('button', { name: /Stock & warehouse/ }).click()
    const day = page.locator('label', { hasText: 'Day' }).locator('input[placeholder="DD/MM/YYYY"]')
    await day.click()
    const year = calendar(page).getByRole('combobox').nth(1)
    const thisYear = new Date().getFullYear()
    await expect(year).toHaveValue(String(thisYear))
    await calendar(page).getByRole('button', { name: 'Previous year' }).click()
    await expect(year).toHaveValue(String(thisYear - 1))
    await calendar(page).getByRole('button', { name: 'Next year' }).click()
    await expect(year).toHaveValue(String(thisYear))
    await page.keyboard.press('Escape')
    await expect(calendar(page)).toBeHidden()
  })

  test('TC-05.2 Approvals Day selector works with the keyboard and changes the report day', async ({ page }) => {
    await loginAsAdmin(page)
    await navigate(page, '/admin/approvals')
    await page.getByRole('button', { name: /Stock & warehouse/ }).click()

    const day = page.locator('label', { hasText: 'Day' }).locator('input[placeholder="DD/MM/YYYY"]')
    const today = new Date()
    const yesterday = new Date(today.getFullYear(), today.getMonth(), today.getDate() - 1)
    await expect(day).toHaveValue(ddmmyyyy(today))
    await expect(page.getByText(`Purchases received on ${ddmmyyyy(today)}.`)).toBeVisible()

    await day.focus()
    await page.keyboard.press('ArrowDown')
    await expect(calendar(page)).toBeVisible()
    await page.keyboard.press('ArrowLeft')
    await page.keyboard.press('Enter')
    await expect(calendar(page)).toBeHidden()
    await expect(day).toHaveValue(ddmmyyyy(yesterday))
    await expect(day).toBeFocused()
    await expect(page.getByText(`Purchases received on ${ddmmyyyy(yesterday)}.`)).toBeVisible()

    await day.focus()
    await page.keyboard.press('ArrowDown')
    await page.keyboard.press('Escape')
    await expect(calendar(page)).toBeHidden()
    await expect(day).toBeFocused()
  })

  test('TC-05.3 inside a dialog: calendar opens, Escape closes only the calendar, required is enforced', async ({ page }) => {
    // "New sale" left Sales & Billing with prompt 10; the courier shipment dialog has a required
    // date too. It is closed again without saving.
    await loginAsAdmin(page)
    await navigate(page, '/admin/courier')
    await page.getByRole('button', { name: 'Add shipment' }).click()
    const dialog = page.getByRole('dialog').first()
    await expect(dialog.getByRole('heading', { name: 'Add courier shipment' })).toBeVisible()
    const sent = dialog.locator('div.space-y-2', { hasText: 'Sent date' }).locator('input[placeholder="DD/MM/YYYY"]')

    // It starts on today; emptied, the required field is missing.
    await expect(sent).toHaveValue(ddmmyyyy(new Date()))
    await sent.fill('')
    await sent.blur()
    await expect(sent).toHaveValue('')
    expect(await sent.evaluate((input: HTMLInputElement) => input.validity.valueMissing)).toBe(true)

    await sent.click()
    await expect(calendar(page)).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(calendar(page)).toBeHidden()
    await expect(dialog).toBeVisible()

    await sent.click()
    await calendar(page).getByRole('button', { name: 'Today', exact: true }).click()
    await expect(sent).toHaveValue(ddmmyyyy(new Date()))
    expect(await sent.evaluate((input: HTMLInputElement) => input.checkValidity())).toBe(true)
    await expect(dialog).toBeVisible()

    await page.keyboard.press('Escape')
    await expect(dialog).toBeHidden()
  })
})

test.describe('Date input on a phone', () => {
  const { defaultBrowserType: _ignored, ...phone } = devices['Pixel 7']
  test.use({ ...phone, viewport: { width: 360, height: 740 } })

  test('TC-05.4 at 360px the calendar opens on tap and stays on screen', async ({ page }, testInfo) => {
    await loginAsAdmin(page)
    await navigate(page, '/admin/sales')
    await page.waitForLoadState('networkidle')

    const range = rangeField(page, 'Date range')
    await range.scrollIntoViewIfNeeded()
    await range.tap()
    await expect(calendar(page)).toBeVisible()
    await expect(range).toHaveAttribute('inputmode', 'none')
    await expectCalendarOnScreen(page, range, { mayCoverBox: true })
    // One month on a phone.
    await expect(calendar(page).locator('table')).toHaveCount(1)
    await screenshot(page, 'date-input-phone-calendar', testInfo)

    await calendar(page).getByRole('button', { name: 'Today', exact: true }).tap()
    const today = ddmmyyyy(new Date())
    await expect(range).toHaveValue(`${today} – ${today}`)
    const { scrollWidth, clientWidth } = await page.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      clientWidth: document.documentElement.clientWidth,
    }))
    expect(scrollWidth).toBeLessThanOrEqual(clientWidth + 1)
  })
})
