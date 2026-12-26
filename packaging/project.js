// Save the editable settings before token expansion. File indices are local to
// one session, so persist paths for every reference, including nested actions.
function mapProjectFiles(d,map){
  d.transform=map(d.transform)
  d.patch=map(d.patch)
  for(const stage of d.stages)for(const a of stage.items)if(a.kind==='copy')a.source=map(a.source)
  for(const r of Object.values(d.removals)){
    for(const k of Object.keys(r.files))r.files[k]=map(r.files[k])
    delete r.previousExecutable
  }
}
// A transform or patch replaced with another file type is no longer one.
function dropReplaced(d,path){
  if(d.transform!=null&&extension(path(d.transform))!=='mst')d.transform=null
  if(d.patch!=null&&extension(path(d.patch))!=='msp')d.patch=null
}
// Projects store the names and choices shown on screen. Raise the format whenever a
// saved setting is added, removed or reworded, and list renames and removals below.
// The default for a new setting must build the same package as before it existed.
const projectFormat=1
const renamedSettings={} // 'Old name':'Current name', or null for a removed setting
const renamedChoices={} // 'Current name':{'Old choice':'Current choice'}, with label for event names
function renameSaved(saved){
  for(const [key,value] of Object.entries(saved)){
    const name=Object.hasOwn(renamedSettings,key)?renamedSettings[key]:key
    if(name!==key)delete saved[key]
    if(name===null)continue
    const choices=Object.hasOwn(renamedChoices,name)?renamedChoices[name]:{}
    if(typeof value==='string'&&Object.hasOwn(choices,value))saved[name]=choices[value]
    else if(name!==key)saved[name]=value
    if(value&&typeof value==='object')renameSaved(value)
  }
}
function addDefaults(saved,defaults){
  for(const [key,value] of Object.entries(defaults)){
    if(!Object.hasOwn(saved,key))saved[key]=structuredClone(value)
    else if(value&&typeof value==='object'&&!Array.isArray(value))addDefaults(saved[key],value)
  }
}
// Bring an earlier project up to the current format. Validation still follows.
function upgradeProject(p){
  if(!Number.isInteger(p.schema)||p.schema<1||p.schema>=projectFormat)return
  renameSaved(p)
  addDefaults(p.values,initialValues)
  addDefaults(p.draft,{...newDraft(p.target),options:defaultOptions()})
  addDefaults(p.ux,defaultUX)
  addDefaults(p.events,defaultEvents)
  p.schema=projectFormat
}
function projectSettings(){
  const d=structuredClone(draft())
  if(d.ps)delete d.ps.open
  for(const k of ['expanded','hashing','hashError','digest'])delete d[k]
  for(const stage of d.stages)for(const a of stage.items)if(a.kind!=='copy')delete a.source
  mapProjectFiles(d,i=>active.includes(i)?files[i]:null)
  return {schema:projectFormat,target:files[primary],draft:d,values,edited:[...editedAppFields],
    customPackageName,roots:[...selectedRoots],extraPaths,ux,events}
}

// Validate before changing the live wizard. Labels, option keys, file references
// and image URLs can all end up in markup, even when their panel is hidden.
function validateProject(p,items){
  function check(ok){if(!ok)throw Error('Invalid project')}
  const string=x=>typeof x==='string'
  const record=x=>x&&typeof x==='object'&&!Array.isArray(x)&&!Object.hasOwn(x,'__proto__')
  const strings=x=>record(x)&&Object.values(x).every(string)
  const list=x=>Array.isArray(x)&&x.every(string)
  const match=(x,sample)=>{
    check(record(x))
    for(const [k,v] of Object.entries(sample)){
      if(Array.isArray(v))check(Array.isArray(x[k]))
      else if(typeof v==='number')check(/^\d{1,6}$/.test(String(x[k]))&&['number','string'].includes(typeof x[k]))
      else check(typeof x[k]===typeof v)
      if(k==='label')check(x[k]===v)
    }
  }
  check(p?.schema===projectFormat&&strings(p.values)&&list(p.edited)&&p.edited.every(k=>Object.hasOwn(appFields,k)))
  check(list(p.roots)&&p.roots.every(x=>roots.includes(x))&&list(p.extraPaths)&&string(p.customPackageName))
  match(p.values,initialValues)
  check(methods.includes(p.values['Detection method'])&&scopes.includes(p.values['Installation scope']))
  check(restartOptions.includes(p.values['Restart behaviour'])&&['System','User'].includes(p.values['Install behaviour']))
  const paths=new Map(items.map(({path},i)=>[path.replaceAll('/','\\'),i]))
  check(paths.has(p.target))
  const d=p.draft
  check([defaultMethod(p.target),'copy','custom'].includes(d.method))
  match(d,{product:'',patchedVersion:'',destination:'',custom:'',removeArgs:''})
  check(strings(d.args)&&strings(d.uninstall)&&strings(d.options)&&record(d.removals)&&Object.hasOwn(d.removals,d.method))
  match(d.options,defaultOptions())
  check(Object.keys(d.options).length===Object.keys(defaultOptions()).length)
  check(!d.archEdited||['x64','x86','ARM64','Architecture independent'].includes(d.architecture))
  for(const key of ['hashError','digest','hashing'])delete d[key]
  if(d.metadata!==undefined){
    check(strings(d.metadata))
    for(const k of ['ProductCode','UpgradeCode'])if(d.metadata[k])check(validProductCode(d.metadata[k]))
  }
  if(d.linkedRule!==undefined)check(strings(d.linkedRule))
  if(d.ps||extension(p.target)==='ps1')check(['64-bit','32-bit'].includes(d.ps.architecture)&&['Inherit','Bypass'].includes(d.ps.policy))
  for(const [key,r] of Object.entries(d.removals)){
    check(Object.hasOwn(installers,key)&&Number.isInteger(r.choice)&&!!removalMethods[r.choice]&&record(r.files)&&strings(r.args))
    for(const k of ['source','nsis','name','vendor','key','path','architecture','policy'])check(r[k]===undefined||string(r[k]))
  }
  check(Array.isArray(d.stages)&&d.stages.length===stageNames.length)
  for(const stage of d.stages){
    check(Array.isArray(stage.items)&&stage.editing===null)
    for(const a of stage.items){
      check(Object.hasOwn(actions,a.kind)&&string(a.kind))
      match(a,{command:'',destination:'',path:'',target:'',key:'',name:'',type:'',data:''})
      if(a.kind==='terminate')check(string(a.processes))
      if(a.kind==='copy')check(paths.has(a.source))
    }
  }
  mapProjectFiles(d,path=>{
    if(path===null)return null
    check(paths.has(path))
    return paths.get(path)
  })
  // Only the MSI method uses these. Earlier versions could save another file type under a different method.
  if(d.method!=='msi')dropReplaced(d,i=>items[i].path)
  check(d.transform===null||extension(items[d.transform].path)==='mst')
  check(d.patch===null||extension(items[d.patch].path)==='msp')
  check(record(p.ux)&&Object.keys(p.ux).length===Object.keys(defaultUX).length)
  for(const [k,sample] of Object.entries(defaultUX))match(p.ux[k],sample)
  for(const app of p.ux.close.apps)match(app,{name:'',description:''})
  const b=p.ux.brand
  check(/^#[a-f\d]{6}$/i.test(b.accent)&&['Classic','Fluent'].includes(b.style))
  for(const data of [b.light,b.dark,b.banner])check(!data||/^data:image\/png;base64,[a-zA-Z0-9+/]+=*$/.test(data))
  check(Array.isArray(p.events)&&p.events.length===defaultEvents.length)
  p.events.forEach((e,i)=>{
    match(e,defaultEvents[i])
    check(['Information','Error','Warning','None'].includes(e.icon))
  })
  return paths.get(p.target)
}

let projectReader=null,sourceMessage='',sourceTone='info',upgrade=null
function pickProjectFile(accept,handler){
  const input=document.createElement('input')
  input.type='file'
  input.accept=accept
  input.onchange=()=>{if(input.files.length)handler(input.files[0])}
  input.click()
}
function openProject(file,allowOrdinary=false){
  if(active.length||page!==0)return
  projectReader?.terminate()
  sourceMessage=''
  const revision=sourceRevision
  let reader
  function finish(data){
    reader?.terminate()
    if(reader!==projectReader)return
    projectReader=null
    if(revision!==sourceRevision||page!==0)return
    const {items,project,ordinary,error}=data
    if(ordinary&&allowOrdinary)return addFiles([{path:file.name,file}])
    sourceTone='error'
    if(ordinary||error){
      sourceMessage=error||'This ZIP has no EZADT project. Choose a PSADT source ZIP.'
    }else if(project===undefined){
      sourceTone='warning'
      sourceMessage='This ZIP has no saved settings. Check the target file and rebuild the settings.'
      return addFiles(items)
    }else if(project?.schema>projectFormat){
      sourceMessage='This project needs a newer version of EZADT. Reload the page or download the latest version.'
    }else{
      try{
        upgradeProject(project)
        const target=validateProject(project,items)
        appendSources(items)
        primary=target
        drafts.set(target,project.draft)
        Object.assign(values,project.values)
        Object.assign(ux,project.ux)
        events.splice(0,events.length,...project.events)
        customPackageName=project.customPackageName
        project.edited.forEach(k=>editedAppFields.add(k))
        extraPaths=project.extraPaths
        selectedRoots.clear()
        project.roots.forEach(x=>selectedRoots.add(x))
        syncTarget()
        sourceRevision++
        sourceTone='info'
        sourceMessage='Opened '+file.name
        show(0)
        $('#replaceTarget')?.focus()
        return
      }catch{
        if(active.length)clearSources()
        sourceMessage='The project settings or files are invalid. Choose the original ZIP or add its Files folder.'
      }
    }
    show(0)
  }
  try{
    reader=projectReader=packagingWorker()
    reader.onmessage=({data})=>finish(data)
    reader.onerror=()=>finish({error:'Cannot open the ZIP. Extract its Files folder and add it here.'})
    reader.postMessage({openProject:file})
    show(0)
  }catch{
    projectReader=reader
    finish({error:'Cannot start the ZIP reader. Reload the page and try again.'})
  }
}

function packageFields(){
  const d=draft(),r=removal()
  return {...values,'Target file':files[primary],'Package name':packageName(),
    'MSI product code':productCode(),'MSI upgrade code':meta().UpgradeCode||'',
    'Detection version':detectionVersion(),'Installed publisher':installedPublisher(),
    Transform:files[transformIndex()],'MSI patch':files[d.patch],Uninstaller:files[r.files[r.choice]]}
}

// Restrict only references that require a particular file type. Custom
// commands and copies can target arbitrary files.
function replacementTypes(i){
  if(i===primary&&!['custom','copy'].includes(method()))return method()==='cmd'?['cmd','bat']:[method()]
  if(i===transformIndex())return ['mst']
  if(method()==='msi'&&draft().patch===i)return ['msp']
  const r=removal()
  if(r&&[2,3].includes(r.choice)&&r.files[r.choice]===i)return [r.choice===2?'exe':'ps1']
  return []
}
function chooseReplacement(i){
  const types=replacementTypes(i)
  pickProjectFile(types.map(type=>'.'+type).join(','),file=>replaceSource(i,file))
}
function replaceSource(i,file){
  if(!active.includes(i)||metadataWorker)return
  const type=extension(file.name),types=replacementTypes(i)
  if(types.length&&!types.includes(type))return toast('Choose a '+types.map(x=>'.'+x).join(' or ')+' file for this action.')
  if(!file.size&&(i===primary||types.length))return toast('The file is empty. Choose another file.')
  const target=primary,revision=sourceRevision,original=files[i]
  const path=original.slice(0,original.lastIndexOf('\\')+1)+file.name
  try{
    checkFiles(sourceEntries().map((entry,n)=>active[n]===i?{path:path.replaceAll('\\','/'),file}:entry))
  }catch(e){return toast(e.message)}
  sourceMessage=''
  function commit(properties){
    metadataStatus=''
    if(revision!==sourceRevision||target!==primary){
      sourceTone='warning'
      sourceMessage='The file list changed. Select Replace to try again.'
      show(page)
      return
    }
    if(i===primary&&method()==='msi'&&!Object.keys(properties).length){
      sourceTone='error'
      sourceMessage='Cannot read the replacement MSI. Choose another file. The original MSI is still in the package.'
      show(page)
      return
    }
    const d=draft()
    if(d&&!upgrade){
      syncRemoval()
      upgrade={before:packageFields(),metadata:meta(),replaced:new Map()}
    }
    const previous=d&&packageFields()
    if(upgrade&&!upgrade.replaced.has(i))upgrade.replaced.set(i,original)
    files[i]=path
    sizes[i]=fileSize(file)
    sourceFiles[i]=file
    for(const other of drafts.values())dropReplaced(other,n=>files[n])
    sourceRevision++
    if(i===primary){
      delete d.digest
      delete d.hashError
      delete d.hashing
      d.ps=type==='ps1'?d.ps||{architecture:'64-bit',policy:'Inherit',open:false}:null
      d.metadata=properties
      const name=properties.Name||file.name.replace(/\.[^.]+$/,'')
      if(!editedAppFields.has('Name'))values.Name=name
      for(const key of ['Publisher','Version']){
        if(!editedAppFields.has(key)&&(properties[key]||method()==='msi'))values[key]=properties[key]||''
      }
      if(!d.archEdited&&properties.Architecture)values.Architecture=properties.Architecture
      if(!d.displayEdited)values['Display name']=meta().Name||values.Name
      if(!d.productEdited)values['Product code']=productCode()
      if(!d.manualDetection&&method()==='msi')values['Detection method']=identityDefault()
      syncCloseDefaults()
    }else if(drafts.has(i)){
      const other=drafts.get(i)
      if(defaultMethod(original)!==defaultMethod(path))drafts.delete(i)
      else for(const key of ['digest','hashing','hashError','metadata'])delete other[key]
    }
    if(d){
      syncSuggestedRule()
      syncRemoval()
      const next=packageFields()
      upgrade.automatic??={}
      for(const key of Object.keys(next))if(next[key]!==previous[key])upgrade.automatic[key]=next[key]
      if(method()==='copy')readCopyHash()
    }
    sourceTone='info'
    sourceMessage='Replaced '+original+(original===path?'':' with '+path)
    show(page)
    if(page===0)$('footer .primary').focus()
  }
  if(i===primary&&['msi','exe','ps1'].includes(type)){
    readMetadata(file,type,commit)
    if(metadataWorker)show(0)
  }else commit({})
}

function upgradeWarnings(){
  if(!upgrade)return []
  const prev=upgrade.metadata,now=meta(),d=draft(),warnings=[]
  const warn=(step,key,message)=>warnings.push({step,key,message})
  const changed=upgrade.replaced.has(primary),msi=changed&&method()==='msi'
  const rule=values['Detection method']
  if(msi&&prev.UpgradeCode&&prev.UpgradeCode.toLowerCase()!==now.UpgradeCode?.toLowerCase())
    warn(4,'MSI upgrade code','The upgrade code changed. Check that both installers belong to the same app.')
  if(msi&&prev.Architecture&&now.Architecture&&prev.Architecture!==now.Architecture)
    warn(1,'Architecture','The MSI architecture changed. Check the target devices.')
  const oldVersion=prev.Version||upgrade.before.Version
  if(changed&&now.Version&&numericVersion(oldVersion)&&numericVersion(now.Version)&&versionGreater(oldVersion,now.Version))
    warn(1,'Version','The new file has an older version. Check that you selected the intended release.')
  if(changed&&now.Version&&values.Version!==now.Version)
    warn(1,'Version','The file reports version '+now.Version+'. Check the saved app version.')
  if(changed&&!msi&&!now.Version&&values.Version===upgrade.before.Version)
    warn(1,'Version','The file has no readable version. Check the saved app version.')
  if(msi&&(!now.Version||!now.ProductCode||!now.Architecture))
    warn(1,'Target file','Some MSI details are missing. Check the version, architecture and product code.')
  if(method()==='msi'&&d.transform!=null&&(changed||upgrade.replaced.has(d.transform)))
    warn(2,'Transform','Check that the transform works with this MSI.')
  if(patched()&&(changed||upgrade.replaced.has(d.patch)))
    warn(2,'Patched version','Check the product code and installed version for this patch.')
  if(msi&&d.product&&d.product!==now.ProductCode)warn(3,'MSI product code','Check the saved uninstall code against the new MSI.')
  if(msi&&rule===methods[6]&&values['Product code']!==now.ProductCode)
    warn(4,'Product code','Check the saved detection code against the new MSI.')
  if(changed&&values['Detection version']!=null&&detectionVersion()!==(installedMetadata().Version||values.Version)&&![methods[3],methods[4],methods[5]].includes(rule)&&!detectionOptions().anyVersion)
    warn(4,'Detection version','Check the saved detection version against the new file.')
  if(changed&&now.Publisher&&values.Publisher!==now.Publisher)warn(1,'Publisher','The file lists '+now.Publisher+' as its publisher. Check the saved publisher.')
  if(changed&&now.Publisher&&[methods[0],methods[1],methods[7]].includes(rule)&&values['Installed publisher']!=null&&installedPublisher()!==now.Publisher)
    warn(4,'Installed publisher','Check the saved publisher against the new file.')
  if(changed&&now.Name&&[methods[0],methods[1]].includes(rule)&&d.displayEdited&&installedName()!==now.Name)
    warn(4,'Display name','Check the saved display name against the new file.')
  if(rule===methods[4])warn(4,'Custom script','Check the detection script for old paths, versions and product codes.')
  const stale=[...upgrade.replaced].filter(([i,path])=>path!==files[i]).map(([,path])=>path.split('\\').pop())
  if(changed&&oldVersion&&oldVersion!==values.Version)stale.push(oldVersion)
  if(msi&&prev.ProductCode&&prev.ProductCode!==now.ProductCode)stale.push(prev.ProductCode)
  const references=s=>s&&stale.some(token=>s.toLowerCase().includes(token.toLowerCase()))
  for(const step of [2,3]){
    const commands=step===2?[d.custom,d.args[d.method]]:[removalTemplate(),d.removeArgs,...Object.values(removal().args)]
    for(const stage of d.stages.slice(step===2?0:2,step===2?2:4))for(const a of stage.items)commands.push(a.command,a.path,a.target,a.data)
    if(commands.some(references))warn(step,'','Check '+titles[step].toLowerCase()+' actions for references to the previous file.')
  }
  if(rule===methods[3]&&references(values['File or folder path']))warn(4,'File or folder path','Update the path if the installed filename changed.')
  if(rule===methods[2]&&references(values['File path']))warn(4,'File path','Update the path if the installed filename changed.')
  if(removal().choice===5&&references(removal().path))warn(3,'File to remove','Check the filename in the removal path.')
  return warnings
}

function warningMessages(warnings){
  return warnings.map(w=>guidance(w.message,'warning')).join('')
}
function upgradeNotices(step){
  return upgrade&&step>=1&&step<=4?'<div id="upgradeNotices"></div>':''
}
function upgradeReview(){
  if(!upgrade)return ''
  const before=upgrade.before,after=packageFields(),warnings=upgradeWarnings()
  const keys=['Name','Publisher','Version','Architecture','Package name','MSI product code','MSI upgrade code','Detection method']
  if(method()==='copy')keys.push('File to remove')
  if(patched())keys.push('Patched version')
  const rule=values['Detection method']
  if([methods[0],methods[1]].includes(rule))keys.push('Display name','Installed publisher')
  if(rule===methods[7])keys.push('Installed publisher')
  if(rule===methods[3])keys.push('File or folder path')
  if(rule===methods[2])keys.push('File path')
  if(![methods[3],methods[4],methods[5]].includes(rule)&&!detectionOptions().anyVersion)keys.push('Detection version')
  const tint=k=>warnings.some(w=>w.key===k)?'file-check':after[k]===upgrade.automatic[k]?'file-updated':''
  const rows=[]
  for(const [i,original] of upgrade.replaced){
    const key=i===primary?'Target file':i===transformIndex()?'Transform':i===draft().patch?'MSI patch':
      i===removal().files[removal().choice]?'Uninstaller':'Supporting file'
    const current=files[i]+(original===files[i]?' (replaced)':'')
    rows.push([key,esc(original),'<span class="file-updated">'+esc(current)+'</span>'])
  }
  for(const k of keys)if(before[k]!==after[k])rows.push([k,esc(before[k]||'None'),
    '<span class="'+tint(k)+'">'+esc(after[k]||'None')+'</span>'])
  const notices=warningMessages(warnings)
  return notices+(rows.length?'<h2>Package changes</h2>'+table(['Field','Previous','Current'],rows,'package-changes'):'')
}

function markUpdates(){
  $('#previousValue')?.remove()
  if(!upgrade||page<1||page>4)return
  const warnings=upgradeWarnings()
  const notices=$('#upgradeNotices')
  const html=warningMessages(warnings.filter(w=>w.step===page))
  if(notices&&notices.dataset.messages!==html){
    notices.innerHTML=html
    notices.dataset.messages=html
  }
  for(const el of document.querySelectorAll('main [data-key],main #packageName,main #targetFile,main #transformFile,main #patchFile,main #removeFile')){
    const key=el.dataset.key||targetLabels[el.id]||'Package name'
    const old=upgrade.before[key],value=targetLabels[el.id]?files[el.value]:el.value
    const warning=warnings.find(w=>w.key===key)
    const changed=old!==undefined&&old!==value&&value===upgrade.automatic[key]
    el.classList.toggle('file-updated',changed&&!warning)
    el.classList.toggle('file-check',!!warning)
    const text=[warning?.message,changed?'Previously '+(old||'empty'):''].filter(Boolean).join(' ')
    if(text){
      el.title=text
      el.setAttribute('aria-description',text)
    }else if(el.hasAttribute('aria-description')){
      el.removeAttribute('title')
      el.removeAttribute('aria-description')
    }
  }
}

// Native title text covers pointer hover. Show the same comparison on keyboard focus.
document.addEventListener('focusin',({target})=>{
  if(!upgrade||!target.matches('main .file-updated:focus-visible,main .file-check:focus-visible')||!target.title)return
  const tip=document.createElement('div')
  tip.id='previousValue'
  tip.textContent=target.title
  tip.setAttribute('aria-hidden','true')
  document.body.append(tip)
  const box=target.getBoundingClientRect()
  tip.style.left=Math.max(4,Math.min(box.left,innerWidth-tip.offsetWidth-8))+'px'
  tip.style.top=(box.top>tip.offsetHeight+12?box.top-tip.offsetHeight-4:box.bottom+4)+'px'
})
document.addEventListener('focusout',()=>$('#previousValue')?.remove())
document.addEventListener('keydown',e=>{if(e.key==='Escape')$('#previousValue')?.remove()})
document.addEventListener('scroll',()=>$('#previousValue')?.remove(),true)
