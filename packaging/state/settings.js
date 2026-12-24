import { setCloseDefaults, initialValues } from '../engine/defaults.js'
import { scopes, roots, defaultRemoval, methods, appFields, defaultOptions } from '../engine/options.js'

function projectSettingsEditor(state,rules){
  const {values,selectedRoots,ux,events,editedAppFields}=state
  const draft=()=>state.draft
  const method=()=>draft()?.method
  const {
    identityDefault, meta, systemInstall, productCode, removeName, removeVendor, removalTemplate,
    copiedPath, installError, detectionSuggestion, detectedMarker, removalSwitches
  }=rules
  const syncCloseDefaults=(d=ux.close)=>setCloseDefaults(values,d)

  function resetIdentity(){
    values['Detection method']=identityDefault()
    values['Display name']=meta().Name||values.Name
    values['Product code']=meta().ProductCode||''
    values['Name match']='Name with version'
    values['Version comparison']='This version or newer'
    values['Installation scope']=systemInstall()?scopes[0]:scopes[1]
    for(const key of ['Detection version','Installed publisher','Edition text','Registry view','File check'])delete values[key]
    for(const key of ['Registry key','Value name','Expected data','File path','File or folder path','Folder name','Executable','Custom script'])values[key]=''
    values['Check file version']='Yes'
    state.extraPaths=[]
    selectedRoots.clear()
    roots.forEach(root=>selectedRoots.add(root))
    if(draft()){
      delete draft().markerChanged
      delete draft().linkedRule
      draft().manualDetection=false
      draft().displayEdited=draft().productEdited=false
    }
  }
  function syncTarget(){
    const d=draft()
    if(d.ps){
      values['PowerShell architecture']=d.ps.architecture
      values['Execution policy']=d.ps.policy
    }
    values['Installation arguments']=d.args[d.method]||''
    values['Uninstallation arguments']=d.removeArgs
    values['Destination folder']=d.destination
    values['Command template']=d.custom
    Object.assign(values,d.options)
    syncRemoval()
  }
  function removal(){
    const d=draft()
    if(!d)return null
    return d.removals[d.method]??=defaultRemoval(d.method,state.primary)
  }
  function syncRemoval(){
    const d=draft(),r=removal()
    values['Removal command']=removalTemplate()
    values['MSI product code']=productCode()
    values['Patched version']=d.patchedVersion
    values['App name']=removeName()
    values['App publisher']=removeVendor()
    values['Uninstall key']=r.key||''
    values['File to remove']=r.path??copiedPath()
    values['Uninstallation arguments']=r.choice===0?d.removeArgs:r.args[r.choice]||''
  }
  function useSuggestion(){
    const rule=detectionSuggestion()
    if(!rule)return
    Object.assign(values,rule.fields)
    delete draft().markerChanged
    if(rule.fields['Product code'])draft().productEdited=false
    draft().linkedRule=rule.fields
    draft().manualDetection=true
    syncCloseDefaults()
    return true
  }
  function syncSuggestedRule(){
    const d=draft(),previous=d?.linkedRule
    if(!previous){
      if(d&&method()==='copy'&&!d.manualDetection&&!installError()){
        d.linkedRule=detectionSuggestion().fields
        Object.assign(values,d.linkedRule)
      }
      return
    }
    if(!Object.entries(previous).every(([k,v])=>values[k]===v)){delete d.linkedRule;return}
    const next=detectionSuggestion()?.fields
    if(method()!=='copy'&&[methods[3],methods[5]].includes(previous['Detection method'])){
      // Consent to clean up a specific value or shortcut never transfers to a new path.
      if(!detectedMarker()){
        delete d.linkedRule
        d.markerChanged=true
        return
      }
      if(['File or folder path','Registry key','Value name'].some(k=>previous[k]!==next?.[k]))return
    }
    if(next&&next['Detection method']===previous['Detection method']){
      Object.assign(values,next)
      d.linkedRule=next
    }else{
      delete d.linkedRule
      d.manualDetection=false
      values['Detection method']=identityDefault()
    }
  }
  function restoreDetection(){
    values['Installation scope']=values['Install behaviour']==='User'?scopes[1]:scopes[0]
    values['Folder name']=initialValues['Folder name']
    values.Executable=initialValues.Executable
    syncCloseDefaults()
    values['Check file version']='Yes'
    selectedRoots.clear()
    roots.forEach(root=>selectedRoots.add(root))
    state.extraPaths=[]
  }
  function editField(k,value,detection=false){
    if(Object.hasOwn(appFields,k))editedAppFields.add(k)
    if(k==='Architecture'&&draft()){
      draft().archEdited=true
      draft().architecture=value
    }
    values[k]=value
    // A product name read from the file identifies the installed app better than the label.
    if(k==='Name'&&!draft()?.displayEdited)values['Display name']=meta().Name||values.Name
    if(detection&&draft()){
      draft().manualDetection=true
      if(k==='Display name')draft().displayEdited=true
      if(k==='Product code')draft().productEdited=true
      delete draft().markerChanged
    }
    const change=updateTarget(k,value)
    if(['Name','Executable','File path','File or folder path','Detection method'].includes(k))syncCloseDefaults()
    if(k==='Install behaviour')values['Installation scope']=scopes[value==='User'?1:0]
    if(detection&&draft()?.linkedRule&&Object.hasOwn(draft().linkedRule,k))delete draft().linkedRule
    if(k==='Detection method'&&value===methods[6]&&!values['Product code'])values['Product code']=productCode()
    if(k==='Detection method'&&value!==methods[0]&&values['Version comparison']==='Any version')values['Version comparison']='This version or newer'
    return change
  }
  function updateTarget(k,value){
    if(k==='Installation arguments'||k==='Uninstallation arguments'){
      values[k]=value
      state.argumentEdits++
    }
    const d=draft()
    if(!d)return
    const r=removal()
    if(Object.hasOwn(d.options,k)){
      d.options[k]=value
      return 'codes'
    }
    if(k==='MSI product code'){
      d.product=value.trim()
      if(!d.manualDetection)values['Product code']=productCode()
    }
    else if(k==='Patched version')d.patchedVersion=value.trim()
    else if(k==='Removal PowerShell')r.architecture=value
    else if(k==='Removal policy')r.policy=value
    else if(k==='App name'){r.name=value;r.source='user'}
    else if(k==='App publisher'){r.vendor=value;r.source='user'}
    else if(k==='Uninstall key'){
      r.key=value
      r.source='user'
      delete r.nsis
    }
    else if(k==='File to remove')r.path=value.trim()
    else if(k==='Uninstallation arguments'&&r.choice!==0){
      r.args[r.choice]=value
    }
    else if(k==='Installation arguments'){
      d.args[d.method]=value
    }
    else if(k==='PowerShell architecture')d.ps.architecture=value
    else if(k==='Execution policy')d.ps.policy=value
    else if(k==='Uninstallation arguments'){d.removeArgs=value}
    else if(k==='Destination folder')d.destination=value
    else if(k==='Command template')d.custom=value
    else if(k==='Removal command')d.uninstall[d.method]=value
    else return
    return 'preview'
  }
  function selectRemoval(choice){
    const r=removal()
    r.source='user'
    delete r.previousExecutable
    r.choice=choice
  }
  function selectUninstaller(file){
    const r=removal()
    r.source='user'
    r.files[r.choice]=file
  }
  function selectPatch(id){
    draft().patch=id
    draft().patchedVersion=''
    syncRemoval()
  }
  function selectMethod(kind){
    draft().method=kind
    resetIdentity()
    syncTarget()
  }
  function resetOptions(){
    Object.assign(draft().options,defaultOptions())
    if(['msi','msp'].includes(method()))draft().args[method()]=''
    syncTarget()
  }
  function useInstallerForRemoval(){
    const r=removal(),args=removalSwitches()
    if(method()!=='exe'||r.choice!==4||!args)return
    r.previousExecutable={file:r.files[2],args:r.args[2]}
    r.choice=2
    r.files[2]=state.primary
    r.args[2]=args
    return true
  }
  function undoInstallerRemoval(){
    const r=removal()
    r.files[2]=r.previousExecutable.file
    r.args[2]=r.previousExecutable.args
    delete r.previousExecutable
    r.choice=4
  }
  // The installer rarely removes its own app. An uninstall key finds the uninstaller Windows runs, so it becomes the default
  // until the user chooses a method. Names alone are unreliable: Signal registers as Signal 8.39.3.
  function applyWinGet(found){
    const r=removal()
    if(!found||!r||method()!=='exe'||r.source==='user')return false
    const use=!!(found.sure&&found.key),before=r.source==='winget'
    if(before?use&&r.key===found.key:!use||r.choice!==2||r.files[2]!==state.primary||r.args[2]?.trim())return false
    for(const k of ['source','nsis','name','vendor','key'])delete r[k]
    r.choice=2
    if(use)setInstalledApp(found,'winget')
    return true
  }
  function setInstalledApp(result,source){
    const r=removal()
    delete r.previousExecutable
    r.source=source
    r.choice=1
    if(result.name)r.name=result.name
    if(result.publisher)r.vendor=result.publisher
    if(result.key)r.key=result.key
    delete r.nsis
    if(result.type==='nullsoft')r.nsis='yes'
  }
  function saveExperience(key,index,d){
    // Number inputs accept 1e3 and 5.0. Saved projects accept digits only.
    for(const k of ['seconds','times','interval'])if(k in d)d[k]=Number(d[k])
    if(key==='close')for(const app of d.apps){app.name=app.name.trim();app.description=app.description.trim()}
    if(key==='event')events[index]=d
    else ux[key]=d
  }
  function editPackageName(value){
    state.customPackageName=value.trim().replace(/(?:\.intunewin)+$/i,'').trim()
  }
  function toggleRoot(i,on){
    if(on)selectedRoots.add(roots[i])
    else selectedRoots.delete(roots[i])
  }
  function toggleRegistry(i,on){
    const other=i===0?1:0
    values['Installation scope']=on?scopes[2]:scopes[other]
  }

  return { draft,method,removal,syncTarget,syncRemoval,syncCloseDefaults,resetIdentity,
    editField,editPackageName,updateTarget,selectMethod,selectPatch,selectRemoval,selectUninstaller,
    selectTransform:id=>{state.draft.transform=id},resetOptions,useInstallerForRemoval,undoInstallerRemoval,
    useSuggestion,syncSuggestedRule,restoreDetection,toggleRoot,toggleRegistry,
    addPath:()=>state.extraPaths.push(''),removePath:i=>state.extraPaths.splice(i,1),
    editPath:(i,value)=>{state.extraPaths[i]=value},setInstalledApp,applyWinGet,saveExperience,
    toggleEvent:i=>{events[i].on=!events[i].on},toggleUX:key=>{ux[key].on=!ux[key].on},
    restart:value=>{values['Restart behaviour']=value} }
}

export { projectSettingsEditor }
