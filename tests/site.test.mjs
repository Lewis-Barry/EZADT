import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {createRequire} from 'node:module'
import {test} from 'node:test'
import {runInNewContext} from 'node:vm'
import siteFiles from '../packaging/site.cjs'

const origin = 'https://ezadt.app'
const files = siteFiles('')
const pages = [...files.keys()].filter(path => path.endsWith('/index.html')).map(path => path.slice(0, -'index.html'.length))
const html = route => files.get(route + 'index.html').toString()
const home = html('/')
const guides = pages.filter(path => path.startsWith('/guides/'))

test('every public page is indexable, has a distinct title and uses its own clean URL', () => {
  const titles = new Set()
  const descriptions = new Set()
  const sitemap = files.get('/sitemap.xml').toString()
  const urls = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map(match => match[1])
  assert.equal(new Set(urls).size, urls.length)
  assert.deepEqual(urls.sort(), pages.map(path => origin + path).sort())
  assert.match(files.get('/robots.txt').toString(), /Allow: \/\s+Sitemap: https:\/\/ezadt\.app\/sitemap\.xml/)
  assert.ok(files.has('/social-card.png'))
  assert.equal(guides.length, 6)
  assert.deepEqual(files.get('/packager/index.html'), readFileSync(new URL('../docs/index.html', import.meta.url)))
  for (const route of pages) {
    const page = html(route)
    assert.doesNotMatch(page, /noindex|nofollow/i)
    assert.equal(page.match(/rel="canonical"/g).length, 1)
    assert.ok(page.includes(`rel="canonical" href="${origin}${route}"`))
    assert.ok(page.includes(`property="og:url" content="${origin}${route}"`))
    const title = page.match(/<title>([^<]+)<\/title>/)[1]
    const description = page.match(/name="description" content="([^"]+)"/)[1]
    assert.ok(title && description)
    assert.ok(page.includes(`property="og:title" content="${title}"`))
    assert.ok(page.includes(`property="og:description" content="${description}"`))
    titles.add(title)
    descriptions.add(description)
  }
  assert.equal(titles.size, pages.length)
  assert.equal(descriptions.size, pages.length)
})

test('a new guide appears in the sitemap with XML escaping', () => {
  const build = new URL('../packaging/site.cjs', import.meta.url)
  const require = createRequire(build)
  const module = {}
  const fs = {
    readdirSync: () => [{name: 'apps&tools', isDirectory: () => true}],
    readFileSync: path => readFileSync(path.replace('apps&tools', 'intune-app-packaging'))
  }
  runInNewContext(readFileSync(build, 'utf8'), {
    module, __dirname: require('node:path').dirname(require.resolve('./site.cjs')),
    require: name => name === 'node:fs' ? fs : require(name), URL, Buffer
  })
  const xml = module.exports('').get('/sitemap.xml').toString()
  assert.ok(xml.includes('<loc>https://ezadt.app/guides/apps&amp;tools/</loc>'))
})

test('guides, About, packager, fragments and all public assets resolve from static HTML', () => {
  for (const guide of guides) assert.ok(home.includes(`href="${guide}"`))
  for (const route of ['/', '/about/', ...guides]) {
    const page = html(route)
    const footer = page.match(/<footer>([\s\S]*?)<\/footer>/)[1]
    assert.ok(footer.includes('By <a href="https://conditionalaccess.uk/">Lewis Barry</a>, Microsoft Intune MVP'))
    if (route !== '/about/') assert.ok(footer.includes('href="/about/">About EZADT</a>'))
    assert.ok(page.includes('href="/packager/"'))
    assert.equal(page.match(/<h1[ >]/g).length, 1)
    for (const [, link] of page.matchAll(/<(?:a|link|img|script|video)\b[^>]*?\b(?:href|src|poster)="([^"]+)"/g)) {
      const url = new URL(link, origin + route)
      if (url.origin !== origin) continue
      assert.doesNotMatch(url.pathname, /\/docs\/|\/site\/|index\.html/)
      const target = url.pathname.endsWith('/') ? url.pathname + 'index.html' : url.pathname
      assert.ok(files.has(target), route + ' links to missing ' + link)
      if (url.hash) assert.ok(files.get(target).includes(`id="${url.hash.slice(1)}"`), route + ' links to missing ' + link)
    }
    const data = JSON.parse(page.match(/<script type="application\/ld\+json">(.+)<\/script>/)[1])
    assert.equal(data.url, origin + route)
    assert.equal(data['@type'], route === '/' ? 'WebSite' : route === '/about/' ? 'AboutPage' : 'Article')
    if (guides.includes(route)) {
      assert.ok(data.image.length)
      assert.ok(page.includes(`<title>${data.headline}</title>`))
      for (const image of data.image) assert.ok(files.has(new URL(image).pathname))
    }
  }
  const title = 'How to package Win32 apps for Intune with EZADT'
  const guide = html('/guides/intune-app-packaging/')
  assert.ok(guide.includes(`<title>${title}</title>`) && guide.includes(`<h1>${title}</h1>`))
})

test('the 404 page stays out of search and its links work from any missing URL', () => {
  const page = files.get('/404.html').toString()
  assert.ok(page.includes('<meta name="robots" content="noindex">'))
  assert.doesNotMatch(page, /rel="canonical"/)
  assert.ok(!files.get('/sitemap.xml').includes('404'))
  for (const [, link] of page.matchAll(/<(?:a|link|img|script)\b[^>]*?\b(?:href|src)="([^"]+)"/g)) {
    if (/^(#|https:)/.test(link)) continue
    assert.ok(link.startsWith('/'), link + ' is relative')
    const {pathname} = new URL(link, origin)
    assert.ok(files.has(pathname.endsWith('/') ? pathname + 'index.html' : pathname), '404 page links to missing ' + link)
  }
})

test('About names the PSADT version bundled with the packager', () => {
  const version = html('/packager/').match(/const toolkitVersion='([^']+)'/)[1]
  assert.ok(html('/about/').includes(`<dd>${version}</dd>`))
})

test('verification is optional and limited to the homepage', () => {
  assert.doesNotMatch(home, /google-site-verification/)
  const verified = siteFiles('sample_123-456')
  assert.ok(verified.get('/index.html').includes('name="google-site-verification" content="sample_123-456"'))
  for (const route of ['/about/', ...guides]) assert.ok(!verified.get(route + 'index.html').includes('google-site-verification'))
  assert.throws(() => siteFiles('"><script>'), /GOOGLE_SITE_VERIFICATION/)
})

test('Matomo counts the live page once and skips previews and automatic redirects', () => {
  const script = files.get('/analytics.js').toString()
  const load = (hostname, redirecting = false) => {
    const window = {}
    const scripts = []
    const document = {
      documentElement: {hasAttribute: name => name === 'data-redirecting' && redirecting},
      createElement: () => ({}), head: {append: tag => scripts.push(tag.src)}
    }
    runInNewContext(script, {window, document, location: {hostname}})
    return {scripts, views: window._paq?.filter(([key]) => key === 'trackPageView').length || 0}
  }
  for (const host of ['', '127.0.0.1', 'localhost']) assert.deepEqual(load(host), {scripts: [], views: 0})
  assert.deepEqual(load('ezadt.app', true), {scripts: [], views: 0})
  assert.deepEqual(load('ezadt.app'), {scripts: ['https://stats.conditionalaccess.uk/matomo.js'], views: 1})
})
