// Stable collections stay linked to the forms. Getters follow the selected
// target and its draft. prepareBuild takes a detached copy of these inputs.
const currentProject={
  values, editedAppFields, files, active, sourceFiles, selectedRoots, ux, events,
  get primary(){return primary},
  get extraPaths(){return extraPaths},
  get customPackageName(){return customPackageName},
  get upgrade(){return upgrade},
  get metadataPending(){return !!metadataWorker},
  get draft(){return draft()}
}

function buildSignature(){
  return revisionKey(sources.revision,projectSettings(),verifyCopy()?draft().digest:undefined)
}

const {
    systemInstall, patched, meta, familyRule, detectionVersion, installedName,
    installedPublisher, editionText, removeName, removeVendor, removeKey, nsisApp,
    productCode, identityDefault, patchError, registryView, powerShellRemoval, remainingSeconds,
    timingIssue, detectedMarker, markerOwner, markerError, markerCleanup, isCopiedFileRule,
    verifyCopy, defaultPackageName, packageName, detectionSuggestion, registryValuePath, detectionOptions,
    detectionError, scriptText, detectionSummaryText, actionIssue, stageError, transformIndex,
    installError, powerShellLaunch, installCommand, processTarget, codeError, returnCodeRows,
    copiedPath, removalTemplate, removalFiles, removalSwitches, removalError, removeCommand,
    processIssue, uxError, plan, outcomeEvent, intuneAppFields, programFields,
    downloadIssues, scriptName, msiUpdate, deploymentOptions, settingsText, packageFields,
    upgradeWarnings, intuneSettings
} = deploymentRules(currentProject)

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
  extraPaths=[]
  selectedRoots.clear()
  roots.forEach(root=>selectedRoots.add(root))
  if(draft()){
    delete draft().markerChanged
    delete draft().linkedRule
    draft().manualDetection=false
    draft().displayEdited=draft().productEdited=false
  }
}
function patchFields(){
  return field('MSI product code')+field('Patched version')+
    note(method()==='msi'?'Existing installations receive the patch. New installations receive the MSI and patch together. Removal uninstalls the app.':
      'Install the base MSI first. Supply a removal command for this patch.')
}
function dependencyPicker(id,list,selected){
  if(!list.length&&selected==null)return ''
  const options=[['','None'],...list.map(i=>[i,files[i]])]
  if(selected!=null&&!list.includes(selected))options.push([selected,'Missing file · '+files[selected]])
  return targetSelect(id,options,selected??'')
}

function architectureNote(){
  const arch=meta().Architecture
  return arch&&values.Architecture!==arch?guidance('The MSI targets '+arch+'. Check the app architecture before packaging.','warning'):''
}
function silentNote(){
  return method()==='exe'&&!draft().args.exe?.trim()?guidance(files[primary]+' has no installation arguments. Check that it installs silently or add arguments in Installation.','warning'):''
}
async function readCopyHash(){
  const d=draft()
  if(method()!=='copy'||values['File check']==='File exists'||d.digest||d.hashing||d.hashError||!sourceFiles[primary])return
  const file=sourceFiles[primary]
  d.hashing=file
  let worker
  try{
    worker=startWorker('#msiWorker')
    const digest=await new Promise((resolve,reject)=>{
      worker.onmessage=({data})=>data.digest?resolve(data.digest):reject()
      worker.onerror=reject
      worker.postMessage({file,type:'hash'})
    })
    if(d.hashing!==file)return
    d.digest=digest
  }catch{
    if(d.hashing!==file)return
    d.hashError='Could not read the copied file. Choose the file again or select File exists.'
  }finally{
    worker?.terminate()
    if(d.hashing===file)d.hashing=false
  }
  if(d!==draft()||!verifyCopy()||job)return
  if(page===4)editDetection()
  if(page===6||page===7)show(page)
}
