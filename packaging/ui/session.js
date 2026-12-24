import { createProject } from '../state/session.js'

// One project per tab. Controllers issue commands through settings, projectFiles and stages.
const session=createProject()
const {state:currentProject,settings,rules,stages,files:projectFiles}=session

// Stable references for rendering. Resolve the current draft and method on every read.
const {values,files,active,sourceFiles,selectedRoots,editedAppFields,ux,events}=currentProject
const {draft,method,removal}=rules

// These transient fields never enter the source ZIP or build snapshot.
const view={
  installOptions:new WeakMap(), powerShellOptions:new WeakMap(),
  page:0, editor:null, advancedOpen:false, commandsOpen:false, summaryType:'Install', eventsOpen:false,
  job:null, downloads:null, projectReader:null, sourceMessage:'', sourceTone:'info',
  metadataWorker:null, metadataStatus:'', scopeChanged:false
}

export {
  session, currentProject, settings, rules, stages, projectFiles, view, values, files, active,
  sourceFiles, selectedRoots, editedAppFields, ux, events, draft, method, removal
}
