import {
  cancelAction, changeAction, editAction, moveAction, removeAction, revealAction, saveAction
} from './controllers/actions.js'
import {
  addPath, editPath, removePath, restoreDetection, setDetectionOpen, toggleRegistry, toggleRoot,
  useSuggestion
} from './controllers/detection.js'
import {
  buildDeployment, clearBuild, copyText, downloadScript, downloadSettings, handoffKey, paintScript,
  resetPreview, saveBuild, selectHandoff
} from './controllers/downloads.js'
import {
  addProcess, changeRestart, changeUX, editProcess, loadUXImage, openUX, previewOperation,
  previewSample, previewTheme, removeProcess, restoreCloseField, saveUX, setAccent,
  setCommandsOpen, setSummary, toggleEvent, toggleEventsPanel, toggleUX
} from './controllers/experience.js'
import {
  continueFromApp, editPackageName, positionTip, restorePackageName, update, validateAppField
} from './controllers/fields.js'
import {
  changeTarget, resetOptions, setInstallOpen, togglePowerShell, undoInstallerRemoval,
  useInstallerForRemoval
} from './controllers/install.js'
import { closePanel, docJump, setTheme, show } from './controllers/navigation.js'
import {
  choose, chooseReplacement, clearList, clearSources, openProject, pickProjectFile, remove,
  dropSources
} from './controllers/sources.js'
import {
  scanFile, scanFilter, scanToggle, wingetAct, wingetLookup, wingetUseUser
} from './controllers/suggestions.js'
import { rules } from './session.js'

// Keep native form and keyboard behaviour. Only event callbacks are visible to HTML.
globalThis.EZADT=Object.freeze({
  addPath, addProcess, buildDeployment, cancelAction, changeAction, changeRestart, changeTarget,
  changeUX, choose, chooseReplacement, clearBuild, clearList, clearSources, closePanel,
  continueFromApp, copyText, docJump, downloadScript, downloadSettings, editAction,
  editPackageName, editPath, editProcess, handoffKey, loadUXImage, moveAction, openProject, openUX,
  packageName:rules.packageName, paintScript, pickProjectFile, positionTip, previewOperation,
  previewSample, previewTheme, remove, removeAction, removePath, removeProcess, resetOptions,
  resetPreview, restoreCloseField, restoreDetection, restorePackageName, revealAction, saveAction,
  saveBuild, saveUX, scanFile, scanFilter, scanToggle, selectHandoff, setAccent, setCommandsOpen,
  setDetectionOpen, setInstallOpen, setSummary, setTheme, show, toggleEvent, toggleEventsPanel,
  togglePowerShell, toggleRegistry, toggleRoot, toggleUX, undoInstallerRemoval, update,
  useInstallerForRemoval, useSuggestion, validateAppField, wingetAct, wingetLookup, wingetUseUser
})
document.addEventListener('dragover',e=>e.preventDefault())
document.addEventListener('drop',dropSources)
show(0)
