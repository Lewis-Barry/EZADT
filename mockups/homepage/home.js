const skip = find('#skip')
const savedChoice = homepageChoice()
const packager = find('.start').href

// A deliberate click should let Back reopen the homepage without redirecting.
function openPackagerLink() {
  history.replaceState(null, '', '#home')
  rememberHomepageChoice(skip.checked)
}

skip.checked = savedChoice !== 'false'
if (savedChoice === 'true' && !location.hash) {
  document.documentElement.setAttribute('data-redirecting', '')
  location.replace(packager)
}

skip.addEventListener('change', () => rememberHomepageChoice(skip.checked))
for (const link of document.querySelectorAll('.start')) {
  link.addEventListener('click', openPackagerLink)
}

const panel = find('#panel')
for (const link of document.querySelectorAll('a[aria-haspopup="dialog"]')) {
  link.addEventListener('click', event => {
    event.preventDefault()
    const template = find(link.hash)
    find('#panel-title').textContent = link.textContent.trim()
    find('.panel-body').replaceChildren(template.content.cloneNode(true))
    panel.showModal()
    panel.scrollTop = 0
  })
}
