// Test scenarios share the browser entry point. Only the VM gets access to internals.
import '../packaging/ui/theme.js'
import '../packaging/ui/main.js'
export { MAX_PROJECT, padVersion, psLiteral, readVersion } from '../packaging/core.js'
export { msiSwitchError } from '../packaging/engine/installers/msi.js'
export {
  methods, scopes, removalMethods, restartOptions, applyOptions, installers
} from '../packaging/engine/options.js'
export { scriptIssue } from '../packaging/engine/scripts.js'
export { validateProject } from '../packaging/project.js'
export { updateTarget } from '../packaging/ui/controllers/fields.js'
export { addFiles, replaceSource, selectTarget } from '../packaging/ui/controllers/sources.js'
export { learn } from '../packaging/ui/documentation.js'
export { detectionReport, detection, preview } from '../packaging/ui/render/detection.js'
export { outputPreview, downloadPage, packageReview, buildPanel } from '../packaging/ui/render/download.js'
export { fieldLabel, field, toolkitFields, intuneFields } from '../packaging/ui/render/fields.js'
export { $ } from '../packaging/ui/dom.js'
export { note, showCommand, v } from '../packaging/ui/render/html.js'
export {
  removalPreview, uninstallation, installPreview, installation, transforms
} from '../packaging/ui/render/install.js'
export { screen } from '../packaging/ui/render/screens.js'
export { source } from '../packaging/ui/render/sources.js'
export { actionText, actionFields, installationSummary } from '../packaging/ui/render/stages.js'
export {
  wingetButton, wingetPanel, wingetField, wingetScopeNote, scanStatus, scanPanel
} from '../packaging/ui/render/suggestions.js'
export {
  session, view, currentProject, values, files, active, sourceFiles, ux, events
} from '../packaging/ui/session.js'
export {
  scanChecked, scanArgs, scanList, scanKey, scanLocked, winget, scanStates
} from '../packaging/ui/suggestions.js'
