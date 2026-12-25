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
