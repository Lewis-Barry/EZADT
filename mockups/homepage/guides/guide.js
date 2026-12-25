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
