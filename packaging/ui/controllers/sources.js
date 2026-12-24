import { extension } from '../../engine/options.js'
import { projectFormat } from '../../project.js'
import { cancelMetadata, readTargetInfo, readCopyHash, readMetadata } from './metadata.js'
import { show, toast } from './navigation.js'
import { $ } from '../dom.js'
import { view, session, active, currentProject, projectFiles, method } from '../session.js'
import { packagingWorker } from '../workers.js'

function clearSources(){
  view.projectReader?.terminate()
  view.projectReader=null
  cancelMetadata()
  view.sourceMessage=''
  session.clear()
  show(0)
}
function clearList(){
  if(window.confirm('Clear the list? This removes your files and settings from this tab.'))clearSources()
}
globalThis.onbeforeunload=event=>{if(active.length&&!view.downloads?.saved)event.preventDefault()}
function receiveFiles(items){
  if(!active.length&&items.length===1&&extension(items[0].path)==='zip')return openProject(items[0].file,true)
  addFiles(items)
}

// Start the file reader only when the target changes, including auto-selection.
function selectTarget(i){
  if(currentProject.primary===i)return
  projectFiles.selectTarget(i)
  readTargetInfo(i)
}
function addFiles(items){
  if(!items.length)return toast('The folder is empty. Choose a folder with files.')
  const previous=currentProject.primary
  try{projectFiles.add(items)}
  catch(error){return toast(error.message)}
  if(view.sourceTone==='error')view.sourceMessage=''
  if(previous!==currentProject.primary)readTargetInfo(currentProject.primary)
  show(0)
}
function choose(folder=false){
  const input=document.createElement('input')
  input.type='file'
  input.multiple=true
  if(folder)input.webkitdirectory=true
  input.onchange=()=>(folder?addFiles:receiveFiles)(Array.from(input.files,file=>({path:file.webkitRelativePath?file.webkitRelativePath.split('/').slice(1).join('/'):file.name,file})))
  input.click()
}
async function dropSources(event){
  event.preventDefault()
  if(view.page!==0)return toast('Open Source files to add files.')
  const revision=projectFiles.revision,items=[]
  async function collect(entry,prefix=''){
    if(entry.isFile){
      const file=await new Promise((ok,fail)=>entry.file(ok,fail))
      items.push({path:prefix+file.name,file})
      return
    }
    const reader=entry.createReader()
    while(true){
      const batch=await new Promise((ok,fail)=>reader.readEntries(ok,fail))
      if(!batch.length)break
      for(const child of batch)await collect(child,prefix+entry.name+'/')
    }
  }
  try{
    const entries=Array.from(event.dataTransfer.items||[],i=>i.webkitGetAsEntry?.()).filter(Boolean)
    if(entries.length){
      for(const entry of entries)await collect(entry)
      if(entries.length===1&&entries[0].isDirectory)for(const item of items)item.path=item.path.split('/').slice(1).join('/')
    }else for(const f of event.dataTransfer.files)items.push({path:f.name,file:f})
    if(revision===projectFiles.revision&&view.page===0)receiveFiles(items)
  }catch{toast('Couldn’t list the files. Select Add files or Add folder to try again.')}
}
function selected(){return [...document.querySelectorAll('td input:checked')].map(e=>+e.value)}
function remove(){
  const s=selected()
  if(!s.length)return toast('Select the files you want to remove.')
  const previous=currentProject.primary
  if(s.includes(currentProject.primary)||currentProject.upgrade)view.sourceMessage=''
  projectFiles.remove(s)
  if(!active.length)return clearSources()
  if(previous!==currentProject.primary)readTargetInfo(currentProject.primary)
  show(0)
}
function pickProjectFile(accept,handler){
  const input=document.createElement('input')
  input.type='file'
  input.accept=accept
  input.onchange=()=>{if(input.files.length)handler(input.files[0])}
  input.click()
}
function openProject(file,allowOrdinary=false){
  if(active.length||view.page!==0)return
  view.projectReader?.terminate()
  view.sourceMessage=''
  const revision=projectFiles.revision
  let reader
  function finish(data){
    reader?.terminate()
    if(reader!==view.projectReader)return
    view.projectReader=null
    if(revision!==projectFiles.revision||view.page!==0)return
    const {items,project,ordinary,error}=data
    if(ordinary&&allowOrdinary)return addFiles([{path:file.name,file}])
    view.sourceTone='error'
    if(ordinary||error){
      view.sourceMessage=error||'This ZIP has no EZADT project. Choose a PSADT source ZIP.'
    }else if(project===undefined){
      view.sourceTone='warning'
      view.sourceMessage='This ZIP has no saved settings. Check the target file and rebuild the settings.'
      return addFiles(items)
    }else if(project?.schema>projectFormat){
      view.sourceMessage='This project needs a newer version of EZADT. Reload the page or download the latest version.'
    }else{
      try{
        session.restore(items,project)
        view.sourceTone='info'
        view.sourceMessage='Opened '+file.name
        show(0)
        $('#replaceTarget')?.focus()
        return
      }catch{
        if(active.length)clearSources()
        view.sourceMessage='The project settings or files are invalid. Choose the original ZIP or add its Files folder.'
      }
    }
    show(0)
  }
  try{
    reader=view.projectReader=packagingWorker()
    reader.onmessage=({data})=>finish(data)
    reader.onerror=()=>finish({error:'Cannot open the ZIP. Extract its Files folder and add it here.'})
    reader.postMessage({openProject:file})
    show(0)
  }catch{
    view.projectReader=reader
    finish({error:'Cannot start the ZIP reader. Reload the page and try again.'})
  }
}

function chooseReplacement(i){
  const types=projectFiles.replacementTypes(i)
  pickProjectFile(types.map(type=>'.'+type).join(','),file=>replaceSource(i,file))
}
function replaceSource(i,file){
  if(!active.includes(i)||view.metadataWorker)return
  const type=extension(file.name)
  let replace
  try{replace=projectFiles.replacement(i,file)}catch(e){return toast(e.message)}
  view.sourceMessage=''
  function commit(properties){
    view.metadataStatus=''
    const {tone,message}=replace(properties)
    if(tone==='info'&&method()==='copy')readCopyHash()
    view.sourceTone=tone
    view.sourceMessage=message
    show(view.page)
    if(tone==='info'&&view.page===0)$('footer .primary').focus()
  }
  if(i===currentProject.primary&&['msi','exe','ps1'].includes(type)){
    readMetadata(file,type,commit)
    if(view.metadataWorker)show(0)
  }else commit({})
}

export {
  clearSources, clearList, selectTarget, addFiles, choose, dropSources, remove, pickProjectFile,
  openProject, chooseReplacement, replaceSource
}
