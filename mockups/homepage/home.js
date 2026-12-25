const find = selector => document.querySelector(selector)
const skip = find('#skip')
const storageKey = 'ezadt.homepage-preview.skip'
const packager = find('.start').href

// Remember this preference only after the visitor has tried the packager.
// Keep #home in the history so Back always opens the start page.
function remember(value) {
  try { localStorage.setItem(storageKey, String(value)) }
  catch { skip.closest('label').hidden = true }
}

function openPackagerLink() {
  history.replaceState(null, '', '#home')
  remember(skip.checked)
}

try {
  const saved = localStorage.getItem(storageKey)
  skip.checked = saved !== 'false'
  if (saved === 'true' && !location.hash) {
    history.replaceState(null, '', '#home')
    location.assign(packager)
  }
} catch { skip.closest('label').hidden = true }

skip.addEventListener('change', () => remember(skip.checked))
for (const link of document.querySelectorAll('.start')) {
  link.addEventListener('click', openPackagerLink)
}

const theme = window.ezadtTheme
const toggle = find('#swapTheme')
const reset = find('#systemThemeButton')
const dark = () => document.documentElement.dataset.theme === 'dark'

function updateThemeControls() {
  toggle.title = dark() ? 'Switch to light mode' : 'Switch to dark mode'
  toggle.setAttribute('aria-label', toggle.title)
  toggle.querySelector('use').setAttribute('href', dark() ? '#sun' : '#moon')
  reset.hidden = theme.preference === 'system'
}
function changeTheme(value) {
  theme.set(value)
  updateThemeControls()
  toggle.focus({preventScroll: true})
}
toggle.addEventListener('click', () => changeTheme(dark() ? 'light' : 'dark'))
reset.addEventListener('click', () => changeTheme('system'))
theme.observe(updateThemeControls)
updateThemeControls()

const demo = find('#demo')
const video = demo.querySelector('video')
const fallback = demo.querySelector('p')
find('#watch').addEventListener('click', () => {
  fallback.hidden = true
  demo.showModal()
  video.src = fallback.querySelector('a').href
  video.play().catch(() => { if (video.error) fallback.hidden = false })
})
video.addEventListener('error', () => { if (demo.open) fallback.hidden = false })
demo.addEventListener('close', () => {
  video.removeAttribute('src')
  video.load()
})

const panel = find('#panel')
for (const link of document.querySelectorAll('a[aria-haspopup="dialog"], #demo a[href^="#"]')) {
  link.addEventListener('click', event => {
    event.preventDefault()
    if (demo.open) demo.close()
    const template = find(link.hash)
    const heading = find('a[aria-haspopup="dialog"][href="' + link.hash + '"]')
    find('#panel-title').textContent = heading.textContent.trim()
    find('.panel-body').replaceChildren(template.content.cloneNode(true))
    panel.showModal()
    panel.scrollTop = 0
  })
}

for (const dialog of [panel, demo]) {
  dialog.querySelector('button').addEventListener('click', () => dialog.close())
  dialog.addEventListener('click', event => {
    if (event.target !== dialog) return
    const rect = dialog.getBoundingClientRect()
    if (event.clientX < rect.left || event.clientX > rect.right ||
        event.clientY < rect.top || event.clientY > rect.bottom) dialog.close()
  })
}
