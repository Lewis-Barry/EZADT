// Check the public pages offline, including visits that start at a guide.
import assert from 'node:assert/strict'
import {once} from 'node:events'
import {chromium} from 'playwright'
import preview from '../preview.cjs'

const browser = await chromium.launch()
const server = preview().listen(0, '127.0.0.1')
try {
  await once(server, 'listening')
  const baseURL = 'http://127.0.0.1:' + server.address().port
  const context = await browser.newContext({baseURL})
  context.setDefaultTimeout(8000)
  const errors = []
  context.on('weberror', error => errors.push(error.error().message))
  context.on('response', response => { if (!response.ok()) errors.push(response.url()) })
  await context.route('**/*', route => {
    const url = route.request().url()
    if (url.startsWith(baseURL + '/')) return route.continue()
    errors.push(url)
    return route.abort()
  })
  const page = await context.newPage()
  await page.goto('/')
  const guides = await page.locator('#guides a').evaluateAll(links => links.map(link => link.pathname))
  assert.equal(new Set(guides).size, 6)
  let screenshots = 0
  for (const path of ['/', '/about/', ...guides]) {
    await page.goto(path)
    assert.equal(await page.locator('link[rel=canonical]').getAttribute('href'), 'https://ezadt.app' + path)
    assert.equal(await page.locator('meta[name=robots][content*=noindex]').count(), 0)
    for (const width of [390, 1280]) {
      await page.setViewportSize({width, height: 844})
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), path + ' overflows at ' + width)
    }
    for (const figure of await page.locator('.screenshot').all()) {
      await figure.locator('img').click()
      const viewer = page.locator('#screenshot-viewer[open]')
      assert.equal(await viewer.locator('h2').innerText(), await figure.locator('figcaption').innerText())
      await viewer.locator('img').evaluate(img => img.decode())
      await page.keyboard.press('Escape')
      screenshots++
    }
  }
  assert.equal(screenshots, 18)
  const guide = '/guides/intune-app-packaging/'
  await page.goto(guide)
  await page.locator('footer').getByRole('link', {name: 'About EZADT'}).click()
  await page.waitForURL('/about/')
  await page.goBack()
  await page.waitForURL(guide)
  const [app] = await Promise.all([
    page.waitForEvent('popup'),
    page.getByRole('link', {name: 'Open EZADT in a new tab'}).click()
  ])
  await app.waitForURL('/packager/')
  await app.getByRole('heading', {name: 'Source files'}).waitFor()
  await app.locator('header .home img').click()
  await app.waitForURL('/#home')
  assert.equal(await app.getByLabel('Skip this page next time').isChecked(), true)
  await app.locator('footer').getByRole('link', {name: 'About EZADT'}).click()
  await app.waitForURL('/about/')
  await app.locator('header .home').click()
  await app.waitForURL('/#home')
  await app.getByRole('link', {name: 'Win32 app packaging for Intune'}).click()
  await app.waitForURL(guide)
  await app.getByRole('heading', {name: 'How to package Win32 apps for Intune with EZADT'}).waitFor()
  await app.close()
  await page.goto('/')
  await page.waitForURL('/packager/')
  await page.goBack()
  assert.equal(page.url(), baseURL + guide)
  // Respond slowly, as a real connection would, and record any frame that shows the homepage.
  const returning = await context.newPage()
  await returning.addInitScript(() => {
    if (location.pathname !== '/') return
    requestAnimationFrame(function check() {
      if (document.querySelector('h1')?.checkVisibility()) sessionStorage.setItem('homepageShown', 'yes')
      requestAnimationFrame(check)
    })
  })
  await returning.route('**/packager/', async route => {
    await new Promise(resolve => setTimeout(resolve, 500))
    await route.continue()
  })
  await returning.goto('/')
  await returning.waitForURL('/packager/')
  assert.equal(await returning.evaluate(() => sessionStorage.getItem('homepageShown')), null, 'the homepage flashes before the packager')
  await returning.close()
  await page.goto('/#guides')
  await page.getByRole('link', {name: 'Create a package'}).click()
  await page.waitForURL('/packager/')
  await page.goBack()
  assert.equal(page.url(), baseURL + '/#home')
  await page.getByLabel('Skip this page next time').uncheck()
  await page.getByRole('link', {name: 'Create a package'}).click()
  await page.waitForURL('/packager/')
  await page.goto('/')
  assert.equal(await page.getByLabel('Skip this page next time').isChecked(), false)
  await page.goto('/about/')
  const [fromAbout] = await Promise.all([
    page.waitForEvent('popup'),
    page.getByRole('link', {name: 'Open EZADT in a new tab'}).click()
  ])
  await fromAbout.waitForURL('/packager/')
  await fromAbout.close()
  await page.goto('/')
  assert.equal(await page.getByLabel('Skip this page next time').isChecked(), false)
  assert.deepEqual(errors, [])
  const missing = await page.goto('/guides/missing/page')
  assert.equal(missing.status(), 404)
  assert.deepEqual(errors.splice(0), [baseURL + '/guides/missing/page'])
  for (const width of [390, 1280]) {
    await page.setViewportSize({width, height: 844})
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), '404 page overflows at ' + width)
  }
  await page.getByRole('heading', {name: 'Page not found'}).waitFor()
  await page.getByRole('link', {name: 'Go to homepage'}).click()
  await page.waitForURL('/#home')
  assert.deepEqual(errors, [])
  console.log('Homepage, About, six guides, 18 lightboxes, return visits and the 404 page passed.')
} finally {
  server.close()
  await browser.close()
}
