// Only count live pages that a visitor actually sees, including direct guide visits.
if (location.hostname === 'ezadt.app' && !document.documentElement.hasAttribute('data-redirecting')) {
  const queue = window._paq = window._paq || []
  const base = 'https://stats.conditionalaccess.uk/'
  queue.push(['setTrackerUrl', base + 'matomo.php'])
  queue.push(['setSiteId', '6'])
  queue.push(['trackPageView'])
  queue.push(['enableLinkTracking'])
  const tracker = document.createElement('script')
  tracker.async = true
  tracker.src = base + 'matomo.js'
  document.head.append(tracker)
}
