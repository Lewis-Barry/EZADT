// The same file map powers the local HTTP preview and the GitHub Pages artifact.
const {mkdirSync, readFileSync, readdirSync, writeFileSync} = require('node:fs')
const {dirname, join} = require('node:path')
const root = join(__dirname, '..')
const source = 'site'
const origin = 'https://ezadt.app'
const read = path => readFileSync(join(root, path))
const cleanPath = path => path.replace(/\/index\.html$/, '/')

// Keep the source HTML usable from file://. Only the public build gets clean URLs.
function publicLinks(html, route) {
  return html.replace(/\b(href|src|poster)="([^"]+)"/g, (original, attribute, value) => {
    if (value.startsWith('#')) return original
    const url = new URL(value, origin + route)
    if (url.origin !== origin) return original
    if (url.pathname === '/docs/index.html') url.pathname = '/packager/'
    else url.pathname = cleanPath(url.pathname.replace(/^\/docs\/assets\//, '/assets/'))
    return `${attribute}="${url.pathname}${url.search}${url.hash}"`
  })
}

function metadata(route, html, images, verification) {
  const url = origin + route
  const home = route === '/'
  const guide = route.startsWith('/guides/')
  const title = html.match(/<title>([^<]+)<\/title>/)[1]
  const description = html.match(/<meta name="description" content="([^"]+)">/)[1]
  const data = home ? {
    '@type': 'WebSite', name: 'EZADT', alternateName: 'Easy App Deployment Toolkit', url
  } : guide ? {
    '@type': 'Article', headline: title, description, url,
    author: {'@type': 'Person', name: 'Lewis Barry', url: 'https://conditionalaccess.uk/'},
    image: images.map(path => origin + path)
  } : {
    '@type': 'AboutPage', name: title, description, url
  }
  const json = JSON.stringify({'@context': 'https://schema.org', ...data}).replaceAll('<', '\\u003c')
  const tags = [
    `<link rel="canonical" href="${url}">`,
    '<meta name="author" content="Lewis Barry, Microsoft MVP for Intune">',
    `<meta property="og:type" content="${guide ? 'article' : 'website'}">`,
    '<meta property="og:site_name" content="EZADT">',
    `<meta property="og:url" content="${url}">`,
    `<meta property="og:title" content="${title.replaceAll('"', '&quot;')}">`,
    `<meta property="og:description" content="${description}">`,
    `<meta property="og:image" content="${origin}/social-card.png">`,
    '<meta property="og:image:width" content="1200">',
    '<meta property="og:image:height" content="630">',
    '<meta property="og:image:alt" content="EZADT logo and name on a dark blue background">',
    '<meta name="twitter:card" content="summary_large_image">',
    `<script type="application/ld+json">${json}</script>`
  ]
  if (home && verification) {
    if (!/^[A-Za-z0-9_-]+$/.test(verification)) throw Error('Use the Google verification token alone in GOOGLE_SITE_VERIFICATION.')
    tags.push(`<meta name="google-site-verification" content="${verification}">`)
  }
  return tags.join('\n  ')
}

function siteFiles(verification = process.env.GOOGLE_SITE_VERIFICATION) {
  const files = new Map()
  function page(route) {
    const html = publicLinks(read(source + route + 'index.html').toString(), route)
    const images = [...html.matchAll(/\bsrc="(\/guides\/screenshots\/[a-z0-9-]+\.png)"/g)].map(match => match[1])
    for (const image of images) files.set(image, read(source + image))
    const output = html
      .replace('<meta name="robots" content="noindex">', () => metadata(route, html, images, verification))
      .replace('</head>', '  <script src="/analytics.js" defer></script>\n</head>')
    files.set(route + 'index.html', Buffer.from(output))
  }

  page('/')
  page('/about/')
  // GitHub Pages serves this file for any missing URL, so it keeps noindex and has no canonical URL.
  files.set('/404.html', Buffer.from(publicLinks(read(source + '/404.html').toString(), '/')))
  for (const entry of readdirSync(join(root, source, 'guides'), {withFileTypes: true})) {
    if (entry.isDirectory() && entry.name !== 'screenshots') page('/guides/' + entry.name + '/')
  }
  for (const asset of ['home.css', 'home.js', 'icons.js', 'package.svg', 'site.js', 'theme.js', 'about/about.css', 'guides/guide.css', 'guides/guide.js']) {
    files.set('/' + asset, read(source + '/' + asset))
  }
  for (const asset of ['robots.txt', 'assets/ezadt.svg', 'assets/ezadt-demo.jpg',
    'assets/intune.svg', 'assets/psadt-light-navheader.png', 'assets/psadt-dark-navheader.png']) {
    files.set('/' + asset, read('docs/' + asset))
  }
  files.set('/social-card.png', read('docs/assets/social-card.png'))
  files.set('/analytics.js', read('packaging/analytics.js'))
  files.set('/packager/index.html', read('docs/index.html'))
  const urls = []
  for (const path of files.keys()) {
    if (!path.endsWith('.html') || path === '/404.html') continue
    const url = new URL(cleanPath(path), origin).href
    urls.push(`  <url><loc>${url.replaceAll('&', '&amp;')}</loc></url>`)
  }
  files.set('/sitemap.xml', Buffer.from(`<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls.join('\n')}
</urlset>
`))
  return files
}

module.exports = siteFiles
if (require.main === module) {
  const files = siteFiles()
  for (const [path, contents] of files) {
    const output = join(root, '_site', path)
    mkdirSync(dirname(output), {recursive: true})
    writeFileSync(output, contents)
  }
  console.log(`Staged ${files.size} files in _site/`)
}
