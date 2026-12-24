import { chooseSetup } from '../core.js'
import { newDraft, extension, appFields, defaultMethod } from '../engine/options.js'
import { entriesFor } from '../engine/sources.ts'

function projectFiles(state,sources,drafts,rules,settings){
  const {values,files,active,editedAppFields,sourceFiles}=state
  const {
    draft, method, removal, syncTarget, resetIdentity, syncCloseDefaults, syncSuggestedRule,
    syncRemoval
  }=settings
  const {identityDefault,meta,productCode,packageFields,transformIndex}=rules
  const entries=()=>entriesFor(sources)

  function pickTarget(){
    if(state.primary!=null)return
    const target=chooseSetup(entries()).replaceAll('/','\\')
    if(target)selectTarget(active.find(i=>files[i]===target))
  }
  function add(items){
    sources.add(items)
    pickTarget()
    if(!values['Display name'])values['Display name']=values.Name
    syncCloseDefaults()
  }
  function remove(ids){
    sources.remove(ids)
    if(ids.includes(state.primary))selectTarget(null)
    else if(state.upgrade){
      for(const id of ids)state.upgrade.replaced.delete(id)
      if(!state.upgrade.replaced.size)state.upgrade=null
    }
    for(const id of ids)drafts.delete(id)
    if(active.length)pickTarget()
  }
  function selectTarget(i){
    if(i===state.primary)return
    state.upgrade=null
    state.primary=i
    if(i!=null&&!drafts.has(i))drafts.set(i,newDraft(files[i]))
    if(i!=null)values.Architecture=draft().architecture||draft().metadata?.Architecture||(extension(files[i])==='msi'?'x64':values.Architecture)
    resetIdentity()
    const filename=i==null?'':files[i].split('\\').pop().replace(/\.[^.]+$/,'')
    applyAppDefaults({Name:filename})
    if(i!=null)syncTarget()
  }
  function applyAppDefaults(properties){
    for(const key of Object.keys(appFields)){
      if(!editedAppFields.has(key))values[key]=properties[key]||''
    }
    if(!draft()?.manualDetection)values['Display name']=meta().Name||values.Name
    if(properties.Architecture&&!draft()?.archEdited)values.Architecture=properties.Architecture
    syncCloseDefaults()
  }
  function applyMetadata(i,file,properties){
    if(state.primary!==i||sourceFiles[i]!==file)return
    const filename=i==null?'':files[i].split('\\').pop().replace(/\.[^.]+$/,'')
    draft().metadata=properties
    applyAppDefaults({Name:filename,...properties})
    if(!draft().manualDetection){
      values['Detection method']=identityDefault()
      values['Product code']=properties.ProductCode||''
    }
    syncRemoval()
  }
  // Restrict only references that require a particular file type. Custom
  // commands and copies can target arbitrary files.
  function replacementTypes(i){
    if(i===state.primary&&!['custom','copy'].includes(method()))return method()==='cmd'?['cmd','bat']:[method()]
    if(i===transformIndex())return ['mst']
    if(method()==='msi'&&draft().patch===i)return ['msp']
    const r=removal()
    if(r&&[2,3].includes(r.choice)&&r.files[r.choice]===i)return [r.choice===2?'exe':'ps1']
    return []
  }
  // Validate the proposed file first. The UI can read metadata asynchronously
  // before committing. Any change to the target or source list cancels the edit.
  function replacement(i,file){
    const type=extension(file.name),types=replacementTypes(i)
    if(types.length&&!types.includes(type))throw Error('Choose a '+types.map(x=>'.'+x).join(' or ')+' file for this action.')
    if(!file.size&&(i===state.primary||types.length))throw Error('The file is empty. Choose another file.')
    const target=state.primary,revision=sources.revision,original=files[i]
    const path=original.slice(0,original.lastIndexOf('\\')+1)+file.name
    const replace=sources.replacement(i,path,file)
    return function commit(properties){
      if(revision!==sources.revision||target!==state.primary)return {tone:'warning',message:'The file list changed. Select Replace to try again.'}
      if(i===state.primary&&method()==='msi'&&!Object.keys(properties).length)
        return {tone:'error',message:'Cannot read the replacement MSI. Choose another file. The original MSI is still in the package.'}
      const d=draft()
      if(d&&!state.upgrade)syncRemoval()
      const previous=d&&packageFields(),metadata=meta()
      replace()
      if(d&&!state.upgrade)state.upgrade={before:previous,metadata,replaced:new Map()}
      if(state.upgrade&&!state.upgrade.replaced.has(i))state.upgrade.replaced.set(i,original)
      if(i===state.primary){
        delete d.digest
        delete d.hashError
        delete d.hashing
        d.ps=type==='ps1'?d.ps||{architecture:'64-bit',policy:'Inherit'}:null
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
        state.upgrade.automatic??={}
        for(const key of Object.keys(next))if(next[key]!==previous[key])state.upgrade.automatic[key]=next[key]
      }
      return {tone:'info',message:'Replaced '+original+(original===path?'':' with '+path)}
    }
  }

  // A replacement can supersede the hash while the worker is reading its file.
  async function hashCopy(read){
    const d=draft()
    if(method()!=='copy'||values['File check']==='File exists'||d.digest||d.hashing||d.hashError||!sourceFiles[state.primary])return
    const file=sourceFiles[state.primary]
    d.hashing=file
    try{
      const digest=await read(file)
      if(d.hashing!==file)return false
      d.digest=digest
    }catch{
      if(d.hashing!==file)return false
      d.hashError='Could not read the copied file. Choose the file again or select File exists.'
    }finally{
      if(d.hashing===file)d.hashing=false
    }
    return d===draft()&&rules.verifyCopy()
  }

  return { entries,add,remove,selectTarget,applyMetadata,replacementTypes,replacement,hashCopy,
    setMetadataPending:pending=>{state.metadataPending=pending},
    get revision(){return sources.revision} }
}

export { projectFiles }
