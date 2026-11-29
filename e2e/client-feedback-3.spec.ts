import { readFileSync } from 'node:fs'

import { devices, expect, test, type Locator, type Page } from '@playwright/test'

import { loginAs, loginAsAdmin } from './auth'
import { evidencePath, note, pdfText } from './support/evidence'

/**
 * Client feedback PDF (power (1).pdf, items 1–58): one test per item or small group of items.
 * Runs on the emulators seeded by scripts/seed-demo-emulator.mjs (dummy "Demo …" data):
 *   node --env-file=.env.test scripts/e2e-demo.mjs
 *
 * Seeded figures the assertions rely on:
 * - Supplier "Demo Eilong Battery Factory": opening credit 50,000; purchases 40 × 6,500 + 20 × 9,800 = 456,000;
 *   approved payments bank 150,000 + cash 60,000 + goods 19,600 = 229,600 → credit 276,400; one goods
 *   payment of 13,000 pending. 5 faulty pieces sent back, 3 replacements received → 2 to receive.
 * - Dealer "Demo Al-Barakah Battery House": orders 82,000 + 50,000 = 132,000; debit 40,000 + 21,000 + 10,000 = 71,000;
 *   pre-replacement RP-1 of 3 pieces (CP-1), 2 returned (RR-1).
 */

const SHOT = (name: string) => evidencePath(`cf3-${name}.png`)
const { defaultBrowserType: _ignored, ...pixel } = devices['Pixel 7']

/** Opens a page through the sidebar (a full reload would sign out: the session is in memory). */
async function go(page: Page, href: string) {
  const link = page.locator(`a[href="${href}"]:visible`).first()
  if (await link.count()) {
    await link.click()
  } else {
    await page.getByRole('button', { name: 'Open menu' }).click()
    await page.getByRole('dialog').locator(`a[href="${href}"]`).click()
  }
  await page.waitForURL(`**${href}`)
  await expect(page.locator('h1').first()).toBeVisible()
}

function tableWithHeader(page: Page, header: string) {
  return page.locator('table').filter({ has: page.getByRole('columnheader', { name: header, exact: true }) }).first()
}

async function headers(table: Locator) {
  return (await table.locator('thead th').allInnerTexts()).map((text) => text.trim().toUpperCase()).filter(Boolean)
}

function row(table: Locator, text: string) {
  return table.locator('tbody tr').filter({ hasText: text }).first()
}

/** Picks an option in the shared Combobox whose button currently shows `placeholder`. */
async function pickCombo(scope: Page | Locator, placeholder: string | RegExp, option: string) {
  await scope.getByRole('combobox').filter({ hasText: placeholder }).first().click()
  const popup = scope.locator('div.absolute.z-50').last()
  await popup.locator('input').fill(option)
  await popup.getByRole('button', { name: new RegExp(option.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')) }).first().click()
}

const source = (file: string) => readFileSync(file, 'utf8')

// The dev server compiles each page on first visit, so the first tests need more time.
test.describe.configure({ timeout: 180_000 })

// ------------------------------------------------------------------------------------------------
test.describe('Suppliers & Imports (items 1, 2, 3, 6, 8, 9)', () => {
  test('F01 rows are clickable and there is no separate View button', async ({ page }) => {
    await loginAsAdmin(page)
    await go(page, '/admin/suppliers')
    const table = tableWithHeader(page, 'Supplier')
    await expect(row(table, 'Demo Eilong Battery Factory')).toBeVisible({ timeout: 20_000 })
    await expect(table.getByRole('button', { name: /^View/ })).toHaveCount(0)
    await row(table, 'Demo Eilong Battery Factory').click()
    const dialog = page.getByRole('dialog')
    await expect(dialog).toBeVisible()
    await expect(dialog).toContainText('Demo Eilong Battery Factory')
    await page.screenshot({ path: SHOT('01-supplier-row-click') })
  })

  test('F02 F03 Import costs, Landed cost and LC status columns are gone; LC column kept behind a flag', async ({ page }, info) => {
    await loginAsAdmin(page)
    await go(page, '/admin/suppliers')
    const cols = await headers(tableWithHeader(page, 'Supplier'))
    expect(cols).not.toContain('IMPORT COSTS')
    expect(cols).not.toContain('LANDED COST')
    expect(cols).not.toContain('LC STATUS')
    note(info, `Supplier table columns: ${cols.join(', ')}`)
    // Item 3: easy to bring back — the column is behind one switch.
    expect(source('src/app/admin/suppliers/page.tsx')).toMatch(/const SHOW_LC_STATUS_COLUMN = false/)
  })

  test('F06 Replace view column shows replacements still due; row opens the replace details', async ({ page }) => {
    await loginAsAdmin(page)
    await go(page, '/admin/suppliers')
    const table = tableWithHeader(page, 'Supplier')
    expect(await headers(table)).toContain('REPLACE VIEW')
    const eilong = row(table, 'Demo Eilong Battery Factory')
    await expect(eilong).toContainText('2 to receive')
    await expect(eilong).toContainText('5 returned, 3 received')
    await eilong.click()
    const dialog = page.getByRole('dialog')
    await expect(dialog).toContainText(/return|replace/i)
    await expect(dialog).toContainText('Demo AK Power Plus 12V')
    await dialog.screenshot({ path: SHOT('06-replace-details') })
  })

  test('F08 F09 Documents column with supply start date; the details hold the document library', async ({ page }) => {
    await loginAsAdmin(page)
    await go(page, '/admin/suppliers')
    const table = tableWithHeader(page, 'Supplier')
    expect(await headers(table)).toContain('DOCUMENTS')
    const eilong = row(table, 'Demo Eilong Battery Factory')
    await expect(eilong).toContainText('Supply since')
    await eilong.click()
    const dialog = page.getByRole('dialog')
    await expect(dialog).toContainText('Supply started on')
    await expect(dialog).toContainText(/document/i)
  })
})

// ------------------------------------------------------------------------------------------------
test.describe('Suppliers (CRM) (items 4, 5, 8, 10, 11, 12)', () => {
  test('F08 no Join date column; F05 product return sheet is on the page', async ({ page }) => {
    await loginAsAdmin(page)
    await go(page, '/admin/supplier-crm')
    const cols = await headers(tableWithHeader(page, 'Supplier'))
    expect(cols).not.toContain('JOINED')
    expect(cols).not.toContain('JOIN DATE')
    await expect(page.getByText('Product return sheet')).toBeVisible()
    const sheet = tableWithHeader(page, 'Returned to supplier')
    await expect(row(sheet, 'Demo Eilong Battery Factory')).toContainText('2 to receive')
  })

  test('F04 F10 F11 row click shows the full account: pieces, debit, outstanding credit', async ({ page }) => {
    await loginAsAdmin(page)
    await go(page, '/admin/supplier-crm')
    const table = tableWithHeader(page, 'Supplier')
    const eilong = row(table, 'Demo Eilong Battery Factory')
    await expect(eilong).toContainText('456,000')
    await expect(eilong).toContainText('229,600')
    await expect(eilong).toContainText('276,400')
    await eilong.click()
    const dialog = page.getByRole('dialog')
    for (const text of ['Pieces taken', '60 pcs', 'Pieces settled', '27 pcs', 'Pieces on credit', '33 pcs', 'Debit amount', '229,600', 'Outstanding credit', '276,400']) {
      await expect(dialog).toContainText(text)
    }
    await dialog.screenshot({ path: SHOT('10-supplier-account') })
  })

  test('F12 details table has the 7 columns', async ({ page }) => {
    await loginAsAdmin(page)
    await go(page, '/admin/supplier-crm')
    await row(tableWithHeader(page, 'Supplier'), 'Demo Eilong Battery Factory').click()
    const dialog = page.getByRole('dialog')
    const details = dialog.locator('table').filter({ has: page.getByRole('columnheader', { name: 'Purchase price' }) }).first()
    const cols = await headers(details)
    for (const col of ['JOIN DATE', 'PRODUCT NAME', 'NOTES', 'SUPPLY VALUE', 'QUANTITY', 'PURCHASE PRICE', 'PAYABLE']) expect(cols).toContain(col)
    await expect(row(details, 'Demo AK Power Plus 12V')).toContainText('650,000')
    await expect(row(details, 'Demo AK Power Plus 12V')).toContainText('40 pcs')
  })
})

// ------------------------------------------------------------------------------------------------
test.describe('Payment Form (item 13)', () => {
  test('F13 Goods / Products swaps the bank fields for goods fields and calculates the amount', async ({ page }) => {
    await loginAsAdmin(page)
    await go(page, '/admin/supplier-payment')
    const form = page.locator('form').first()
    await expect(form.getByRole('button', { name: 'Bank', exact: true })).toBeVisible()
    await expect(form.getByText('Sending type')).toBeVisible()

    await form.getByRole('button', { name: 'Goods / Products' }).click()
    await expect(form.getByText('Sending type')).toBeHidden()
    for (const label of ['Product name', 'Quantity', 'Unit price', 'Delivery address', 'Phone number', 'Voucher picture', 'Note']) {
      await expect(form.getByText(label, { exact: false }).first()).toBeVisible()
    }
    await pickCombo(page, 'Select supplier', 'Demo Eilong Battery Factory')
    const quantityInput = form.locator('div', { has: page.getByText(/^Quantity/) }).locator('input').first()
    const unitInput = form.locator('div', { has: page.getByText(/^Unit price/) }).locator('input').first()
    await quantityInput.fill('3')
    await unitInput.fill('2500')
    await expect(form).toContainText('7,500')
    await unitInput.fill('3000')
    await expect(form).toContainText('9,000')
    await page.screenshot({ path: SHOT('13-goods-payment'), fullPage: true })

    await form.getByRole('button', { name: 'Cash', exact: true }).click()
    await expect(form.getByText('Product name')).toBeHidden()
  })

  test('F13 a goods payment goes through the same approval and then counts as debit', async ({ page }) => {
    await loginAsAdmin(page)
    await go(page, '/admin/supplier-payment')
    const list = tableWithHeader(page, 'Method')
    const pendingRow = row(list, 'goods payment waiting for approval')
    await expect(pendingRow).toContainText(/pending/i)
    await pendingRow.getByRole('button', { name: 'Approve' }).click()
    // Two-stage: the admin holds both stages, so it may need a second approve.
    const confirm = page.getByRole('dialog').getByRole('button', { name: /Approve|Confirm|Authorize/ })
    if (await confirm.count()) await confirm.first().click()
    await page.waitForTimeout(1000)
    const again = row(list, 'goods payment waiting for approval').getByRole('button', { name: 'Approve' })
    if (await again.count()) {
      await again.click()
      if (await confirm.count()) await confirm.first().click()
    }
    await go(page, '/admin/supplier-crm')
    await expect(row(tableWithHeader(page, 'Supplier'), 'Demo Eilong Battery Factory')).toContainText('242,600', { timeout: 15_000 })
  })
})

// ------------------------------------------------------------------------------------------------
test.describe('Dealers (CRM) (items 13b, 14, 15, 16, 19, 43, 44)', () => {
  test('F13b F15 F16 F43 columns: no Joined, Total Debit, Replacement Given / Return', async ({ page }, info) => {
    await loginAsAdmin(page)
    await go(page, '/admin/customers')
    const table = tableWithHeader(page, 'Dealer')
    const cols = await headers(table)
    note(info, `Dealer table columns: ${cols.join(', ')}`)
    expect(cols).not.toContain('JOINED')
    expect(cols).toContain('TOTAL DEBIT')
    expect(cols).toContain('REPLACEMENT GIVEN')
    expect(cols).toContain('REPLACEMENT RETURN')
    const barakah = row(table, 'Demo Al-Barakah Battery House')
    const cells = barakah.locator('td')
    const index = (name: string) => cols.indexOf(name)
    await expect(cells.nth(index('PURCHASE'))).toContainText('132,000')
    await expect(cells.nth(index('TOTAL DEBIT'))).toContainText('71,000')
    await expect(cells.nth(index('REPLACEMENT GIVEN'))).toContainText('3')
    await expect(cells.nth(index('REPLACEMENT RETURN'))).toContainText('2')
    await page.screenshot({ path: SHOT('15-dealers-table'), fullPage: true })
  })

  test('F19 each figure has a short detail and the last transaction date', async ({ page }) => {
    await loginAsAdmin(page)
    await go(page, '/admin/customers')
    const barakah = row(tableWithHeader(page, 'Dealer'), 'Demo Al-Barakah Battery House')
    await expect(barakah.getByText(/^Last \d{2}\/\d{2}\/\d{4}$/)).toHaveCount(5)
    await expect(barakah).toContainText('3 payments')
    await expect(barakah).toContainText('1 entry')
  })

  test('F14 Purchase column: order count (conflicts with item 19, recorded as a note)', async ({ page }, info) => {
    await loginAsAdmin(page)
    await go(page, '/admin/customers')
    const barakah = row(tableWithHeader(page, 'Dealer'), 'Demo Al-Barakah Battery House')
    const showsOrders = (await barakah.getByText(/\d+ orders?/).count()) > 0
    note(info, showsOrders
      ? 'Purchase cell still shows "N orders" as the item-19 detail line. Item 14 asked to remove the order count — confirm with the client which wins.'
      : 'Purchase cell shows no order count.')
  })

  test('F44 address is compact (small text, clamped to 2 lines)', async ({ page }) => {
    await loginAsAdmin(page)
    await go(page, '/admin/customers')
    const address = row(tableWithHeader(page, 'Dealer'), 'Demo Al-Barakah Battery House').getByText('Kashipur Bazar', { exact: false })
    const style = await address.evaluate((el) => {
      const s = getComputedStyle(el)
      return { fontSize: parseFloat(s.fontSize), clamp: s.webkitLineClamp, height: el.getBoundingClientRect().height, lineHeight: parseFloat(s.lineHeight) }
    })
    expect(style.fontSize).toBeLessThanOrEqual(12)
    expect(style.clamp).toBe('2')
    expect(style.height).toBeLessThanOrEqual(style.lineHeight * 2 + 2)
  })
})

// ------------------------------------------------------------------------------------------------
test.describe('Sidebar (items 20, 21, 31, 41)', () => {
  test('F31 F20 F21 all six forms are grouped at the top; F41 Seller List hidden', async ({ page }) => {
    await loginAsAdmin(page)
    const sidebar = page.locator('aside').first()
    const firstGroup = sidebar.locator('div.space-y-1').first()
    await expect(firstGroup).toContainText('Forms')
    const labels = (await firstGroup.locator('a').allInnerTexts()).map((t) => t.trim())
    expect(labels).toEqual(['Order Form', 'Deposit Form', 'Payment Form', 'Comment Form', 'Complaint Form', 'Replacement Form'])
    await expect(sidebar.getByRole('link', { name: 'Seller List' })).toHaveCount(0)
    expect(source('src/lib/erp/features.ts')).toMatch(/sellerList: false/)
    await sidebar.screenshot({ path: SHOT('31-sidebar-forms') })
  })
})

// ------------------------------------------------------------------------------------------------
test.describe('Comment Form (item 21)', () => {
  test('F21 dealer selection, authorization and print', async ({ page }) => {
    await loginAsAdmin(page)
    await go(page, '/admin/comment')
    await expect(page.getByRole('combobox').filter({ hasText: 'Select dealer' }).first()).toBeVisible()
    const list = tableWithHeader(page, 'Subject')
    const pendingRow = row(list, 'CM-0002')
    await pendingRow.getByRole('button', { name: 'Authorize' }).click()
    const confirm = page.getByRole('dialog').getByRole('button', { name: /Authorize|Confirm|Approve/ })
    if (await confirm.count()) await confirm.first().click()
    // The list shows pending comments by default; authorized ones are under the status filter.
    await expect(row(list, 'CM-0002')).toHaveCount(0, { timeout: 10_000 })
    await page.getByRole('combobox').filter({ hasText: 'Pending' }).last().click()
    await page.getByRole('option', { name: /Authorized|Approved/ }).first().click()
    await expect(row(list, 'CM-0002')).toContainText('Authorized')
    const popupPromise = page.waitForEvent('popup')
    await row(list, 'CM-0002').getByRole('button', { name: 'Print' }).click()
    const popup = await popupPromise
    await expect(popup.locator('body')).toContainText('Dealer')
    await popup.screenshot({ path: SHOT('21-comment-print') })
  })
})

// ------------------------------------------------------------------------------------------------
test.describe('Leads (items 22, 23, 24, 25)', () => {
  test('F22 F25 several phones / WhatsApp numbers and note suggestions; F24 new lead waits for approval', async ({ page }) => {
    await loginAsAdmin(page)
    await go(page, '/admin/leads')
    await page.getByRole('button', { name: /Add lead/ }).first().click()
    const dialog = page.getByRole('dialog')
    await expect(dialog).toBeVisible()
    await dialog.getByRole('button', { name: /Add (another )?phone/i }).first().click()
    await dialog.getByRole('button', { name: /Add (another )?WhatsApp/i }).first().click()
    await expect(dialog).toContainText('Monthly Sales')
    await expect(dialog).toContainText('Complaints')
    await expect(dialog).toContainText('His Demands')
    await expect(dialog).toContainText('Our Plus Points')
    await dialog.screenshot({ path: SHOT('22-lead-form') })

    await dialog.locator('input').first().fill('Demo E2E Lead Shop')
    const phones = dialog.locator('input[type="tel"], input[inputmode="tel"], input[placeholder*="01"]')
    if ((await phones.count()) > 0) await phones.first().fill('01700000501')
    await dialog.getByRole('button', { name: /Save lead|Submit/ }).click()
    await expect(page.getByText(/sent for approval|awaiting approval|submitted/i).first()).toBeVisible({ timeout: 10_000 })
  })

  test('F23 search suggests zones, areas and addresses', async ({ page }) => {
    await loginAsAdmin(page)
    await go(page, '/admin/leads')
    await page.getByPlaceholder(/Search/).first().fill('Nathullabad')
    await expect(page.getByText('Demo Nathullabad Auto Battery').first()).toBeVisible()
    await page.getByPlaceholder(/Search/).first().fill('Demo Barishal')
    await expect(page.getByText(/Demo Barishal/).first()).toBeVisible()
    await page.screenshot({ path: SHOT('23-lead-search') })
  })

  test('F24 pending leads are kept apart from active leads', async ({ page }) => {
    await loginAsAdmin(page)
    await go(page, '/admin/leads')
    await expect(page.getByText('Demo Charfasson Solar Point')).toHaveCount(0)
    await page.getByRole('button', { name: /Awaiting approval/ }).first().click()
    await expect(page.getByText('Demo Charfasson Solar Point').first()).toBeVisible()
  })
})

// ------------------------------------------------------------------------------------------------
test.describe('Dealer Portal (items 26–30)', () => {
  test('F26 F28 payment reminder text is editable; statement JPG sends', async ({ page }, info) => {
    await loginAsAdmin(page)
    await go(page, '/admin/portal-access')
    const dealerRow = page.locator('tr').filter({ hasText: 'Demo Al-Barakah Battery House' }).first()
    await dealerRow.getByRole('button', { name: 'Notify' }).click()
    const dialog = page.getByRole('dialog')
    await dialog.getByText('Payment reminder').first().click()
    const text = dialog.locator('textarea').first()
    await expect(text).toBeEditable()
    await text.fill('Demo: please clear BDT 61,000 by 10 December. Thank you.')
    await dialog.getByRole('button', { name: /Send/ }).click()
    await expect(dialog).toContainText(/Saved to their portal inbox/, { timeout: 20_000 })
    await expect(dialog).toContainText('please clear BDT 61,000')
    note(info, `WhatsApp status after send: ${(await dialog.innerText()).match(/Saved to their portal inbox\.\s*([^\n]+)/)?.[1] ?? 'n/a'}`)
    await dialog.screenshot({ path: SHOT('26-custom-reminder') })

    await page.keyboard.press('Escape')
    await dealerRow.getByRole('button', { name: 'Notify' }).click()
    await dialog.getByText('Statement (JPG)').first().click()
    await dialog.getByRole('button', { name: /Send/ }).click()
    await expect(dialog).toContainText(/Saved to their portal inbox/, { timeout: 30_000 })
    await dialog.screenshot({ path: SHOT('28-statement-jpg') })
  })

  test('F29 F30 register a login, copy password, dealer changes password and files a complaint', async ({ page, browser }) => {
    await loginAsAdmin(page)
    await go(page, '/admin/portal-access')
    const dealerRow = page.locator('tr').filter({ hasText: 'Demo Joshim Store' }).first()
    await dealerRow.getByRole('button', { name: 'Register login' }).click()
    const dialog = page.getByRole('dialog')
    const password = 'demoPass123'
    await dialog.locator('input[type="email"], input[placeholder*="example"]').first().fill('demo-joshim@example.com')
    await dialog.locator('input').filter({ hasNot: page.locator('[type=email]') }).last().fill(password)
    await dialog.getByRole('button', { name: /Save login/ }).click()
    await expect(page.getByText(/account is ready|Login saved|saved/i).first()).toBeVisible({ timeout: 20_000 })
    await page.keyboard.press('Escape')
    await expect(dealerRow.getByRole('button', { name: 'Copy password' })).toBeVisible()
    await expect(dealerRow.getByRole('button', { name: 'Edit / password' })).toBeVisible()

    // The dealer signs in to their own portal.
    const dealerContext = await browser.newContext()
    const dealer = await dealerContext.newPage()
    await dealer.goto('/')
    await dealer.locator('input[name="identifier"]').fill('demo-joshim@example.com')
    await dealer.locator('input[type="password"]').fill(password)
    await dealer.locator('button[type="submit"]').click()
    await dealer.waitForURL('**/portal**', { timeout: 30_000 })

    // Change password from the portal.
    await dealer.getByRole('button', { name: 'Change password' }).first().click()
    const pw = dealer.getByRole('dialog')
    await pw.locator('#current-password').fill(password)
    await pw.locator('#new-password').fill('demoPass456')
    await pw.locator('#confirm-password').fill('demoPass456')
    await pw.locator('button[type="submit"]').click()
    await expect(pw.getByText('Your password was changed')).toBeVisible({ timeout: 20_000 })
    await dealer.keyboard.press('Escape')

    // Complaint from the portal.
    await dealer.locator('a[href="/portal/complaints"]:visible').first().click()
    await dealer.waitForURL('**/portal/complaints')
    await expect(dealer.getByText(/complaint/i).first()).toBeVisible()
    await dealer.screenshot({ path: SHOT('30-portal-complaints'), fullPage: true })
    await dealerContext.close()

    // CRM keeps the new password (item 29: sync).
    await page.reload()
    await loginAsAdmin(page)
    await go(page, '/admin/portal-access')
    await page.locator('tr').filter({ hasText: 'Demo Joshim Store' }).first().getByRole('button', { name: 'Edit / password' }).click()
    await expect.poll(async () => {
      const values = await page.getByRole('dialog').locator('input').evaluateAll((els) => els.map((el) => (el as HTMLInputElement).value))
      return values.includes('demoPass456')
    }, { timeout: 15_000 }).toBe(true)
  })
})

// ------------------------------------------------------------------------------------------------
test.describe('Complaint → Replacement → Return (items 32–36)', () => {
  test('F32 complaint shows its linked replacement with the Pre-Replacement mark', async ({ page }) => {
    await loginAsAdmin(page)
    await go(page, '/admin/complaint')
    const filter = page.getByRole('combobox').filter({ hasText: 'Pending' }).first()
    if (await filter.count()) {
      await filter.click()
      await page.getByRole('option', { name: /All/ }).first().click()
    }
    const cp1 = page.locator('tr').filter({ hasText: 'Demo: battery not holding charge' }).first()
    await expect(cp1).toContainText('Pre-Replacement')
    await cp1.getByText('Track').click()
    await expect(page.getByRole('dialog')).toContainText('RP-')
    await page.getByRole('dialog').screenshot({ path: SHOT('32-complaint-track') })
    await page.keyboard.press('Escape')
    await expect(page.locator('tr').filter({ hasText: 'Demo: swollen case' })).toContainText('From dealer portal')
    await page.screenshot({ path: SHOT('32-complaints'), fullPage: true })
  })

  test('F33 approve a complaint, give a replacement from it, approve; it lands in Replacement Return', async ({ page }) => {
    await loginAsAdmin(page)
    await go(page, '/admin/complaint')
    const cp2 = page.locator('tr').filter({ hasText: 'Demo: swollen case' }).first()
    await cp2.getByRole('button', { name: 'Approve' }).click()
    const confirm = page.getByRole('dialog').getByRole('button', { name: /Approve|Confirm/ })
    if (await confirm.count()) await confirm.first().click()

    await go(page, '/admin/replacement')
    await pickCombo(page, 'Select dealer', 'Demo Joshim Store')
    await pickCombo(page, /Select the dealer.s complaint/, 'CP-')
    await expect(page.getByText('Demo Mileage King 100Ah').first()).toBeVisible()
    const guarantee = page.locator('form').first().getByPlaceholder('DD/MM/YYYY')
    for (let i = 0; i < (await guarantee.count()); i += 1) {
      if (!(await guarantee.nth(i).inputValue())) await guarantee.nth(i).fill('01/12/2027')
    }
    await page.locator('form textarea').first().fill('Demo: swollen case')
    await page.getByRole('button', { name: 'Submit for approval' }).click()
    await expect(page.getByText(/sent for approval/i).first()).toBeVisible({ timeout: 15_000 })

    const list = tableWithHeader(page, 'Complaint')
    const newRow = row(list, 'Demo Joshim Store')
    await newRow.getByRole('button', { name: 'Approve' }).click()
    if (await confirm.count()) await confirm.first().click()

    await go(page, '/admin/replacement-return')
    await expect(page.locator('tr').filter({ hasText: 'Demo Joshim Store' }).first()).toBeVisible({ timeout: 15_000 })
    await page.screenshot({ path: SHOT('33-awaiting-return'), fullPage: true })
  })

  test('F34 F35 courier suggestions with custom name; pending returnables with comments per dealer', async ({ page }) => {
    await loginAsAdmin(page)
    await go(page, '/admin/replacement-return')
    const form = page.locator('form').first()
    const courier = form.locator('select, [role=combobox]').filter({ hasText: /No courier/ }).first()
    await courier.click()
    for (const name of ['Sundarban Courier Service', 'Raj Courier Service', 'Other / Custom courier name']) {
      await expect(page.getByText(name, { exact: false }).last()).toBeVisible()
    }
    await page.keyboard.press('Escape')

    await pickCombo(page, 'Select dealer', 'Demo Al-Barakah Battery House')
    const summary = page.locator('aside, div').filter({ hasText: 'Demo Mileage King 100Ah' }).filter({ hasText: /still|pending|return/i }).last()
    await expect(summary).toContainText('Demo Mileage King 100Ah')
    await expect(page.getByText('Demo: dealer will send next week').first()).toBeVisible()
    await page.screenshot({ path: SHOT('35-pending-returnables'), fullPage: true })
  })

  test('F36 approved return offers courier image upload', async ({ page }) => {
    await loginAsAdmin(page)
    await go(page, '/admin/replacement-return')
    const filter = page.getByRole('combobox').filter({ hasText: 'Pending' }).last()
    await filter.click()
    await page.getByRole('option', { name: /Approved|All/ }).first().click()
    const rr = page.locator('tr').filter({ hasText: '2 of 3 faulty pieces' }).first()
    await expect(rr.getByRole('button', { name: /courier|upload|image/i }).first()).toBeVisible()
  })
})

// ------------------------------------------------------------------------------------------------
test.describe('Replacement sheets, battery report, damage (items 37–40, 48–50)', () => {
  test('F37 battery report can be linked to a company-supplied product', async ({ page }) => {
    await loginAsAdmin(page)
    await go(page, '/admin/battery-report')
    await page.getByText('The company (return / replacement)').click()
    await expect(page.getByText(/Company|Supplier/).first()).toBeVisible()
    await expect(page.getByRole('combobox').filter({ hasText: /product/i }).first()).toBeVisible()
    await page.screenshot({ path: SHOT('37-battery-company'), fullPage: true })
  })

  test('F38 suppliers replacement sheet rows open details', async ({ page }) => {
    await loginAsAdmin(page)
    await go(page, '/admin/supplier-replacement-sheet')
    await page.locator('tr').filter({ hasText: 'SR-' }).first().click()
    const dialog = page.getByRole('dialog')
    await expect(dialog).toContainText('Demo: cells dead on arrival')
    await expect(dialog).toContainText(/Problem/i)
    await expect(dialog).toContainText(/Solution/i)
    await dialog.screenshot({ path: SHOT('38-supplier-sheet-details') })
  })

  test('F39 F40 dealers replacement sheet: "Received" label and clickable rows', async ({ page }) => {
    await loginAsAdmin(page)
    await go(page, '/admin/replacement-sheet')
    await expect(page.getByText('Received', { exact: true }).first()).toBeVisible()
    await expect(page.getByText('Replaced', { exact: true })).toHaveCount(0)
    await page.locator('tr').filter({ hasText: 'RP-' }).first().click()
    const dialog = page.getByRole('dialog')
    for (const text of ['Problem', 'Solution', 'Demo: new batteries sent before the faulty ones came back']) await expect(dialog).toContainText(text)
    await dialog.screenshot({ path: SHOT('39-replacement-details') })
  })

  test('F48 Report damage button stays inside its card; F49 product suggestions; F50 link to supplier sheet', async ({ page }) => {
    await loginAsAdmin(page)
    await go(page, '/admin/damage-products')
    const button = page.getByRole('button', { name: /Report damage/ })
    const card = page.locator('div.rounded-xl, div.rounded-2xl').filter({ has: button }).last()
    const [b, c] = await Promise.all([button.boundingBox(), card.boundingBox()])
    expect(b && c && b.x + b.width <= c.x + c.width + 1).toBeTruthy()
    await expect(page.locator('tr').filter({ hasText: /DMG-1(?!\d)/ }).first()).toContainText('SR-')
    await expect(page.getByRole('button', { name: 'Link to replacement sheet' }).first()).toBeVisible()

    await button.click()
    const dialog = page.getByRole('dialog')
    const productField = dialog.locator('input, button[role=combobox]').first()
    await productField.click()
    if ((await productField.evaluate((el) => el.tagName)) === 'INPUT') await productField.fill('Demo')
    else await page.locator('div.absolute.z-50 input').last().fill('Demo')
    await expect(page.getByText('Demo Mileage King 100Ah').last()).toBeVisible()
    await page.screenshot({ path: SHOT('49-damage-product-suggest') })
  })
})

// ------------------------------------------------------------------------------------------------
test.describe('Courier Update (items 46, 47)', () => {
  test('F46 per-record invoice PDF and F47 total sheet PDF carry the company branding', async ({ page }, info) => {
    await loginAsAdmin(page)
    await go(page, '/admin/courier')
    const courierRow = page.locator('tr').filter({ hasText: 'INV-DEMO-2' }).first()
    await courierRow.getByRole('button', { name: 'Download shipment invoice' }).click()
    const [single] = await Promise.all([page.waitForEvent('download'), page.getByRole('menuitem', { name: 'Invoice PDF' }).click()])
    const singleFile = evidencePath('cf3-46-courier-invoice.pdf')
    await single.saveAs(singleFile)
    expect(pdfText(singleFile)).toMatch(/power international/i)
    expect(pdfText(singleFile)).toContain('INV-DEMO-2')

    const [all] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Export PDF' }).click()])
    const allFile = evidencePath('cf3-47-courier-sheet.pdf')
    await all.saveAs(allFile)
    expect(pdfText(allFile)).toMatch(/power international/i)
    const { execFileSync } = await import('node:child_process')
    const images = execFileSync('pdfimages', ['-list', allFile], { encoding: 'utf8' }).trim().split('\n').length - 2
    note(info, `Images (logo) in the total sheet PDF: ${images}`)
    expect(images).toBeGreaterThan(0)
  })
})

// ------------------------------------------------------------------------------------------------
test.describe('Accounting & Finance (items 51, 52, 53, 55)', () => {
  test('F51 F55 reporting periods and From / To range; F52 expense and suppliers payment; F53 three pie charts', async ({ page }, info) => {
    await loginAsAdmin(page)
    await go(page, '/admin/finance')
    const periodSelect = page.getByRole('combobox').first()
    await periodSelect.click()
    for (const name of ['Last 7 days', 'Last 15 days', 'Last month', 'Yearly', 'Custom range']) {
      await expect(page.getByRole('option', { name })).toBeVisible()
    }
    await page.getByRole('option', { name: 'Yearly' }).click()
    const supplierCard = page.locator('a, div').filter({ hasText: /^Suppliers payment/ }).first()
    await expect(page.getByText('Suppliers payment').first()).toBeVisible()
    await expect(page.locator('main')).toContainText('229,600')
    await expect(page.locator('main')).toContainText('Demo custom expense')
    for (const title of ['Sales vs Purchase', 'Total expense breakdown', 'Debit vs Credit']) await expect(page.getByText(title).first()).toBeVisible()
    note(info, `Supplier payment card: ${await supplierCard.innerText().catch(() => '')}`)
    await page.screenshot({ path: SHOT('53-finance-yearly'), fullPage: true })

    await periodSelect.click()
    await page.getByRole('option', { name: 'Last 7 days' }).click()
    // Seeded supplier payments are 10–50 days old, so the 229,600 total must drop out.
    await expect(page.locator('main')).not.toContainText('229,600')
    await expect(page.locator('main')).toContainText('Demo custom expense')
  })
})

// ------------------------------------------------------------------------------------------------
test.describe('Central Management (item 56)', () => {
  test('F56 one place for products, couriers, statuses, zones; a new courier shows up in forms', async ({ page }) => {
    await loginAsAdmin(page)
    await go(page, '/admin/master-data')
    for (const tab of ['Products', 'Courier companies', 'Statuses', 'Zones & sub-zones']) await expect(page.getByText(tab).first()).toBeVisible()
    await page.getByRole('tab', { name: /Courier companies/ }).click()
    await page.getByPlaceholder('New courier company name').fill('Demo Express Courier')
    await page.getByRole('button', { name: 'Add courier' }).click()
    await expect(page.getByText('Demo Express Courier').first()).toBeVisible({ timeout: 10_000 })

    await go(page, '/admin/replacement')
    await page.locator('form').first().locator('select, [role=combobox]').filter({ hasText: /No courier/ }).first().click()
    await expect(page.getByText('Demo Express Courier').last()).toBeVisible()
  })
})

// ------------------------------------------------------------------------------------------------
test.describe('Terminology (items 42, 45)', () => {
  test('F42 F45 money columns say Credit / Debit, not Due / Paid', async ({ page }, info) => {
    await loginAsAdmin(page)
    const leftovers: string[] = []
    for (const [href, header] of [['/admin/customers', 'Dealer'], ['/admin/supplier-crm', 'Supplier']] as const) {
      await go(page, href)
      const cols = await headers(tableWithHeader(page, header))
      expect(cols).not.toContain('DUE')
      expect(cols).not.toContain('PAID')
      const text = await page.locator('main').innerText()
      for (const match of text.matchAll(/[^\n]*\b(Due|Paid|Total paid)\b[^\n]*/g)) leftovers.push(`${href}: ${match[0].trim()}`)
    }
    note(info, leftovers.length ? `Leftover Due/Paid wording: ${[...new Set(leftovers)].join(' | ')}` : 'No Due/Paid wording left on these pages.')
  })
})

// ------------------------------------------------------------------------------------------------
test.describe('Calendar (item 58)', () => {
  test('F58 date picker has Today, month and year navigation', async ({ page }) => {
    await loginAsAdmin(page)
    await go(page, '/admin/supplier-payment')
    await page.getByRole('button', { name: 'Open calendar' }).first().click()
    const cal = page.getByRole('dialog').last()
    for (const name of ['Previous month', 'Next month', 'Previous year', 'Next year']) await expect(cal.getByRole('button', { name })).toBeVisible()
    await expect(cal.getByRole('button', { name: 'Today', exact: true })).toBeVisible()
    await cal.screenshot({ path: SHOT('58-calendar') })
  })
})

// ------------------------------------------------------------------------------------------------
test.describe('Phone tables (items 7, 17, 18, 57)', () => {
  test.use({ ...pixel, viewport: { width: 390, height: 844 } })

  for (const [href, header, name] of [
    ['/admin/suppliers', 'Supplier', 'Demo Eilong Battery Factory'],
    ['/admin/customers', 'Dealer', 'Demo Al-Barakah Battery House'],
    ['/admin/supplier-crm', 'Supplier', 'Demo Eilong Battery Factory'],
  ] as const) {
    test(`F07 F17 F57 zoom and F18 pinned first column on ${href}`, async ({ page }) => {
      await loginAsAdmin(page)
      await go(page, href)
      const table = tableWithHeader(page, header)
      await expect(row(table, name)).toBeVisible({ timeout: 20_000 })
      const zoomIn = page.getByRole('button', { name: 'Zoom in table' }).first()
      await expect(zoomIn).toBeVisible()
      const before = (await table.boundingBox())!.width
      await zoomIn.click()
      await zoomIn.click()
      await expect.poll(async () => (await table.boundingBox())!.width).toBeGreaterThan(before)
      await page.getByRole('button', { name: 'Zoom out table' }).first().click()
      await page.getByRole('button', { name: 'Reset table zoom' }).first().click()

      const firstCell = row(table, name).locator('td').first()
      expect(await firstCell.evaluate((el) => getComputedStyle(el).position)).toBe('sticky')
      const startX = (await firstCell.boundingBox())!.x
      await table.evaluate((el) => (el.parentElement!.scrollLeft = 400))
      await page.waitForTimeout(300)
      expect(Math.abs((await firstCell.boundingBox())!.x - startX)).toBeLessThan(2)
      await page.screenshot({ path: SHOT(`57-phone-${href.split('/').pop()}`) })
    })
  }
})

// Keeps the unused import list honest when tests are filtered.
void loginAs
