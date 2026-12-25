const skip = find('#skip')
const savedChoice = homepageChoice()
const packager = find('.start')

skip.checked = savedChoice !== 'false'
if (savedChoice === 'true' && !location.hash) {
  document.documentElement.setAttribute('data-redirecting', '')
  location.replace(packager.href)
}

skip.addEventListener('change', () => rememberHomepageChoice(skip.checked))
packager.addEventListener('click', () => {
  // A deliberate click should let Back reopen the homepage without redirecting.
  history.replaceState(null, '', '#home')
  rememberHomepageChoice(skip.checked)
})
