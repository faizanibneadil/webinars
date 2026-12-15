import { expect, test } from '@playwright/test'

test.describe('Frontend', () => {
  test('landing page shows the hero and sign up link', async ({ page }) => {
    await page.goto('http://localhost:3000')
    await expect(page).toHaveTitle(/live online classes/)
    await expect(page.locator('h1').first()).toContainText('Your classroom')
    await expect(page.getByRole('link', { name: 'Sign up' }).first()).toBeVisible()
  })

  test('sign up as a student lands on the student dashboard, then log out', async ({ page }) => {
    const username = `e2e_${Date.now()}`
    await page.goto('http://localhost:3000/signup')
    await page.getByLabel('Full name').fill('E2E Student')
    await page.getByLabel('Username').fill(username)
    await page.getByLabel('Password', { exact: true }).fill('password123')
    await page.getByLabel('Confirm password').fill('password123')
    await page.getByRole('button', { name: 'Create student account' }).click()
    // Sign-up + login hash the password twice, and the first dev compile is slow
    await expect(page).toHaveURL(/\/student$/, { timeout: 15_000 })
    await expect(page.getByRole('heading', { name: 'Hi E2E' })).toBeVisible()
    // Log out lives in the account menu (sidebar on desktop, avatar in the top bar on phones)
    await page.getByRole('button', { name: 'Account menu' }).filter({ visible: true }).click()
    await page.getByRole('menuitem', { name: 'Log out' }).click()
    await expect(page).toHaveURL('http://localhost:3000/')
  })
})
