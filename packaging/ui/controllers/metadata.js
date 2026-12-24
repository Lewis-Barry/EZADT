import { extension, appFields, validProductCode } from '../../engine/options.js'
import { editDetection } from './detection.js'
import { validateAppField, restorePackageName } from './fields.js'
import { show } from './navigation.js'
import { $ } from '../dom.js'
import { architectureNote } from '../render/sources.js'
import {
  view, currentProject, sourceFiles, files, projectFiles, editedAppFields, values
} from '../session.js'
import { startWorker } from '../workers.js'

function cancelMetadata(){
  view.metadataWorker?.terminate()
  view.metadataWorker=null
  projectFiles.setMetadataPending(false)
  view.metadataStatus=''
}
function readTargetInfo(i){
  cancelMetadata()
  const file=sourceFiles[i]
  if(i==null||!['msi','exe','ps1'].includes(extension(files[i])))return
  const type=extension(files[i])
  const fallback='Some MSI details are unavailable. Fill in the missing fields.'
  readMetadata(sourceFiles[i],type,properties=>{
    view.metadataStatus=type==='msi'&&!Object.keys(appFields).every(k=>properties[k])?fallback:''
    projectFiles.applyMetadata(i,file,properties)
    if(view.page===1){
      $('#metadataStatus').textContent=view.metadataStatus
      for(const key of Object.keys(appFields)){
        const input=$('#app-'+key)
        if(!editedAppFields.has(key))input.value=values[key]
        if(input.hasAttribute('aria-invalid'))validateAppField(input)
      }
      $('[data-key="Architecture"]').value=values.Architecture
      $('#architectureNote').innerHTML=architectureNote()
      if(!currentProject.customPackageName)restorePackageName()
    }else if(view.page===0){
      for(const button of document.querySelectorAll('.replace-source'))button.disabled=false
      $('#readingMetadata')?.remove()
    }else if([2,3,4,6,7].includes(view.page))show(view.page)
  })
}
function readMetadata(file,type,done){
  let worker
  function finish(properties){
    if(worker!==view.metadataWorker)return
    worker.terminate()
    view.metadataWorker=null
    projectFiles.setMetadataPending(false)
    for(const key of ['ProductCode','UpgradeCode'])if(!validProductCode(properties[key]||''))delete properties[key]
    done(properties)
  }
  if(typeof Worker==='undefined')return done({})
  try{
    view.metadataWorker=worker=startWorker('#msiWorker')
    projectFiles.setMetadataPending(true)
    view.metadataStatus='Reading file details…'
    worker.onmessage=event=>finish(event.data)
    worker.onerror=()=>finish({})
    worker.postMessage({file,type})
  }catch{
    worker?.terminate()
    view.metadataWorker=null
    projectFiles.setMetadataPending(false)
    done({})
  }
}
async function fileHash(file){
  let worker
  try{
    worker=startWorker('#msiWorker')
    return await new Promise((resolve,reject)=>{
      worker.onmessage=({data})=>data.digest?resolve(data.digest):reject()
      worker.onerror=reject
      worker.postMessage({file,type:'hash'})
    })
  }finally{
    worker?.terminate()
  }
}
async function readCopyHash(){
  if(!await projectFiles.hashCopy(fileHash)||view.job)return
  if(view.page===4)editDetection()
  if(view.page===6||view.page===7)show(view.page)
}

export { cancelMetadata, readTargetInfo, readMetadata, readCopyHash }
