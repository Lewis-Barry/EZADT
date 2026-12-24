import { checkFiles } from '../core.js'
import { initialValues, defaultUX, defaultEvents } from '../engine/defaults.js'
import { roots } from '../engine/options.js'
import { revisionKey, prepareBuild } from '../engine/plan.ts'
import { deploymentRules } from '../engine/rules.js'
import { ProjectSources } from '../engine/sources.ts'
import { upgradeProject, validateProject, serializeProject, projectFormat } from '../project.js'
import { projectFiles } from './files.js'
import { projectSettingsEditor } from './settings.js'
import { stageEditor } from './stages.js'

// A session owns one editable project. Every target has its own draft.
// The UI owns navigation, pending workers, dialogs and downloads.
function createProject(){
  const sources=new ProjectSources()
  const drafts=new Map()
  const state={
    files:sources.files, active:sources.active, sourceFiles:sources.sourceFiles,
    primary:null, values:{...initialValues}, editedAppFields:new Set(),
    selectedRoots:new Set(roots), extraPaths:[], customPackageName:'',
    ux:structuredClone(defaultUX), events:structuredClone(defaultEvents),
    upgrade:null, metadataPending:false, argumentEdits:0,
    get draft(){return drafts.get(this.primary)}
  }
  const rules=deploymentRules(state)
  const settings=projectSettingsEditor(state,rules)
  const files=projectFiles(state,sources,drafts,rules,settings)
  const stages=stageEditor(state,rules)

  function clear(){
    sources.clear()
    drafts.clear()
    state.primary=null
    state.upgrade=null
    state.metadataPending=false
    state.editedAppFields.clear()
    for(const key of Object.keys(state.values))delete state.values[key]
    Object.assign(state.values,initialValues)
    state.customPackageName=''
    state.extraPaths=[]
    state.selectedRoots.clear()
    roots.forEach(x=>state.selectedRoots.add(x))
    Object.assign(state.ux,structuredClone(defaultUX))
    state.events.splice(0,state.events.length,...structuredClone(defaultEvents))
  }

  function restore(items,saved){
    const project=structuredClone(saved)
    upgradeProject(project)
    const target=validateProject(project,items)
    checkFiles(items)
    clear()
    sources.add(items)
    state.primary=target
    drafts.set(target,project.draft)
    Object.assign(state.values,project.values)
    Object.assign(state.ux,project.ux)
    state.events.splice(0,state.events.length,...project.events)
    state.customPackageName=project.customPackageName
    project.edited.forEach(k=>state.editedAppFields.add(k))
    state.extraPaths=project.extraPaths
    state.selectedRoots.clear()
    project.roots.forEach(x=>state.selectedRoots.add(x))
    settings.syncTarget()
  }

  function buildSignature(){
    return revisionKey(sources.revision,serializeProject(state,projectFormat),rules.verifyCopy()?state.draft.digest:undefined)
  }

  return {
    state, rules, settings, files, stages, clear, restore, buildSignature,
    projectSettings:()=>structuredClone(serializeProject(state,projectFormat)),
    build:()=>prepareBuild(state,sources.revision,projectFormat)
  }
}

export { createProject }
