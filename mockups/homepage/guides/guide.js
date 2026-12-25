// A first visit can start at a guide. Keep any choice made on the homepage.
document.querySelector('.guide-intro .primary').addEventListener('click', () => {
  if (homepageChoice() === null) rememberHomepageChoice(true)
})

// Mark the current section in the sticky contents list.
const links = [...document.querySelectorAll('.contents a')]
const sections = links.map(link => document.querySelector(link.hash))
function updateContents() {
  const last = document.documentElement.scrollHeight - innerHeight - scrollY < 2
  const index = last ? links.length - 1 : Math.max(0,
    sections.findLastIndex(section => section.getBoundingClientRect().top <= 44))
  if (links[index].hasAttribute('aria-current')) return
  for (const link of links) link.removeAttribute('aria-current')
  links[index].setAttribute('aria-current', 'location')
}
addEventListener('scroll', updateContents, {passive: true})
addEventListener('resize', updateContents)
updateContents()

// Keep the PNG links usable when JavaScript is off or a reader opens a new tab.
const viewer = document.querySelector('#screenshot-viewer')
const picture = viewer.querySelector('.screenshot-body')
for (const figure of document.querySelectorAll('.screenshot')) {
  const link = figure.querySelector('a')
  link.setAttribute('aria-haspopup', 'dialog')
  link.addEventListener('click', event => {
    if (event.button || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
    event.preventDefault()
    const image = link.querySelector('img').cloneNode()
    image.loading = 'eager'
    // Firefox captured two pixels per CSS pixel on the Retina display.
    image.style.setProperty('--capture-width', `${image.getAttribute('width') / 2}px`)
    viewer.querySelector('h2').textContent = figure.querySelector('figcaption').textContent
    picture.replaceChildren(image)
    viewer.showModal()
    picture.scrollTo(0, 0)
  })
}
viewer.addEventListener('close', () => picture.replaceChildren())
