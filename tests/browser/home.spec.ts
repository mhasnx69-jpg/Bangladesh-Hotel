import { test, expect } from '@playwright/test'

test('mobile booking bar is visible, menu closes with Escape and the discount carries into the quote', async ({ page }) => {
  await page.setViewportSize({width:390, height:844})
  const home = await page.goto('/')
  expect(home?.headers()['content-security-policy']).toContain("script-src-attr 'none'")
  expect(home?.headers()['x-frame-options']).toBe('DENY')
  const search = page.getByRole('button', { name:'Check availability' })
  await expect(search).toBeInViewport({ratio:1})
  await page.getByRole('button', { name:'Open navigation' }).click()
  await expect(page.getByRole('navigation')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page.getByRole('navigation')).toBeHidden()
  await expect(page.getByRole('button', { name:'Open navigation' })).toBeFocused()
  await page.getByRole('button',{name:'Family',exact:true}).click()
  await expect(page.locator('.roomRail article')).toHaveCount(1)
  await expect(page.locator('.roomRail')).toContainText('Premium Four Bed')
  await page.getByRole('button',{name:'All',exact:true}).click()
  await expect(page.locator('.roomRail article')).toHaveCount(3)
  await page.locator('.stayDeal').click()
  await expect(page.locator('.staySummary')).toContainText('2 nights')
  await expect(page.locator('.stayDeal')).toHaveAttribute('aria-pressed','true')
  await search.click()
  await expect(page).toHaveURL(/promo=COAST10/)
  await page.getByRole('link',{name:'View room',exact:true}).first().click()
  await page.getByRole('link',{name:'Choose dates & book'}).click()
  await expect(page.getByLabel('Promo code (optional)')).toHaveValue('COAST10')
  await page.getByRole('button',{name:'See total & continue'}).click()
  await expect(page.getByRole('group',{name:'Choose your rate'})).toBeVisible()
})

test('date and currency controls fit the smallest phone and desktop in both languages', async ({page}) => {
  await page.goto('/')
  for (const width of [320,375,768,1024,1440]) {
    await page.setViewportSize({width,height:850})
    for (const lang of ['bn','en']) {
      await page.getByLabel('Language',{exact:true}).selectOption(lang)
      await page.evaluate(() => document.fonts.ready)
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
      await expect(page.locator('.staySearch .search')).toBeInViewport({ratio:1})
    }
  }
})
