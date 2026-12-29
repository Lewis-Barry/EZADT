const skip = find('#skip')
const savedChoice = homepageChoice()
const packager = find('.start')

skip.checked = savedChoice !== 'false'

skip.addEventListener('change', () => rememberHomepageChoice(skip.checked))
packager.addEventListener('click', () => {
  // A deliberate click should let Back reopen the homepage without redirecting.
  history.replaceState(null, '', '#home')
  rememberHomepageChoice(skip.checked)
})
