const find = selector => document.querySelector(selector)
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

for (const dialog of document.querySelectorAll('dialog')) {
  dialog.querySelector('button').addEventListener('click', () => dialog.close())
  dialog.addEventListener('click', event => {
    if (event.target !== dialog) return
    const rect = dialog.getBoundingClientRect()
    if (event.clientX < rect.left || event.clientX > rect.right ||
        event.clientY < rect.top || event.clientY > rect.bottom) dialog.close()
  })
}
