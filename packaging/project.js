import { initialValues, defaultUX, defaultEvents } from './engine/defaults.js'
import {
  newDraft, defaultOptions, appFields, roots, methods, scopes, restartOptions, defaultMethod,
  validProductCode, extension, installers, removalMethods, stageNames, actionKinds
} from './engine/options.js'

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
      check(actionKinds.includes(a.kind))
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

function serializeProject(input,format){
  const {
    files, primary, active, values, editedAppFields, customPackageName, selectedRoots, extraPaths,
    ux, events
  }=input
  const d=structuredClone(input.draft)
  if(d.ps)delete d.ps.open
  for(const k of ['expanded','hashing','hashError','digest'])delete d[k]
  for(const stage of d.stages)for(const a of stage.items)if(a.kind!=='copy')delete a.source
  mapProjectFiles(d,i=>active.includes(i)?files[i]:null)
  return {schema:format,target:files[primary],draft:d,values,edited:[...editedAppFields],
    customPackageName,roots:[...selectedRoots],extraPaths,ux,events}
}

export { upgradeProject, validateProject, mapProjectFiles, serializeProject, projectFormat }
