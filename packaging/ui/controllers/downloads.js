import { toolkitVersion } from '../../engine/options.js'
import { show, toast } from './navigation.js'
import { $ } from '../dom.js'
import { highlightScript, I } from '../render/html.js'
import { view, rules, session, draft } from '../session.js'
import { packagingWorker } from '../workers.js'

function clearBuild(){
  if(view.job){
    view.job.worker?.terminate()
    view.job=null
  }
  if(view.downloads){
    URL.revokeObjectURL(view.downloads.package)
    URL.revokeObjectURL(view.downloads.source)
    view.downloads=null
  }
}
function saveBuild(kind){
  if(!view.downloads)return
  const link=document.createElement('a')
  link.href=view.downloads[kind]
  link.download=view.downloads.plan.name+(kind==='package'?'.intunewin':'.zip')
  link.click()
  view.downloads.saved=true
}
function saveText(filename,text){
  const link=document.createElement('a')
  link.href=URL.createObjectURL(new Blob(['\ufeff',text],{type:'text/plain;charset=utf-8'}))
  link.download=filename
  link.click()
  setTimeout(()=>URL.revokeObjectURL(link.href),1000)
}
function downloadSettings(){
  if(view.downloads)saveText(view.downloads.plan.name+'-Intune.txt',view.downloads.plan.report(view.downloads.sha256))
}
function buildDeployment(){
  if(view.job)return
  show(7)
  if(rules.downloadIssues().length||view.downloads)return
  const current=view.job={}
  const status=$('#buildStatus'), progress=$('#buildProgress')
  const [create,cancel]=document.querySelectorAll('#buildPanel button')
  create.hidden=true
  cancel.hidden=progress.hidden=false
  status.textContent='Loading PSAppDeployToolkit '+toolkitVersion
  function fail(message){
    if(view.job!==current)return
    clearBuild()
    status.textContent=message
    status.className='error'
    create.hidden=false
    cancel.hidden=progress.hidden=true
  }
  try{
    if(!crypto.subtle)throw Error('Open the site over HTTPS or localhost to create a package.')
    const snapshot=session.build()
    current.worker=packagingWorker()
    current.worker.onerror=()=>fail('The packaging worker stopped. Reload the page and try a smaller folder.')
    current.worker.onmessage=({data})=>{
      if(view.job!==current)return
      if(data.error)return fail(data.error)
      if(data.status){
        status.textContent=data.status+' · '+data.percent+'%'
        progress.value=data.percent
        return
      }
      if(!draft()||rules.downloadIssues().length||snapshot.signature!==session.buildSignature()){
        clearBuild()
        show(7)
        return
      }
      current.worker.terminate()
      view.job=null
      view.downloads={
        plan:snapshot,sourceSize:data.source.size,
        source:URL.createObjectURL(data.source),
        package:URL.createObjectURL(new Blob([data.bytes],{type:'application/octet-stream'})),
        size:data.bytes.length,sha256:data.sha256,script:data.script
      }
      show(7)
      $('.file-action .primary').focus({preventScroll:true})
    }
    const input=snapshot.request
    const send=()=>{if(view.job===current)current.worker.postMessage({...input,archive:$('#toolkit')?.textContent||''})}
    if(document.readyState!=='loading')return send()
    // The toolkit is the last part of the page. A slow connection may still be loading it.
    document.addEventListener('DOMContentLoaded',send,{once:true})
    // Edge fires no event when the connection drops, so stop once no more data arrives.
    let size
    const watch=setInterval(()=>{
      const loading=view.job===current&&document.readyState==='loading',before=size
      size=$('#toolkit')?.textContent.length
      if(loading&&size!==before)return
      clearInterval(watch)
      if(loading)fail('The toolkit stopped loading. Check your connection and try again, or reload the page.')
    },5000)
  }catch(e){
    fail(e.message)
  }
}

function paintScript(editor){
  const copy=editor.nextElementSibling
  copy.innerHTML=highlightScript(editor.value)+'\n'
  copy.scrollTop=editor.scrollTop
}
async function copyText(i,button){
  if(i===0&&rules.detectionError())return
  const el=button?button.previousElementSibling:$('#'+['ps','install','uninstall'][i])
  const text=i===0?(view.page===7&&view.downloads?view.downloads.plan.detector.text:rules.scriptText()):el.textContent
  try{
    await navigator.clipboard.writeText(text)
    if(!button)return toast('Copied')
    clearTimeout(button.feedback)
    button.innerHTML=I('Checkmark Circle')+'Copied'
    button.classList.add('success')
    button.feedback=setTimeout(()=>{button.innerHTML=I('Copy')+'Copy';button.classList.remove('success')},1800)
  }
  catch{
    if(i===0&&view.page===7)$('#ps').closest('details').open=true
    const r=document.createRange()
    r.selectNodeContents(el)
    getSelection().removeAllRanges()
    getSelection().addRange(r)
    toast('Automatic copy failed. Press Ctrl+C or ⌘C to copy the selected text.')
  }
}
function downloadScript(){
  if(view.page===7&&view.downloads)return saveText(view.downloads.plan.detector.name,view.downloads.plan.detector.text)
  if(!rules.detectionError())saveText(rules.scriptName(),rules.scriptText())
}
function selectHandoff(index){
  const tabs=document.querySelectorAll('.handoff [role=tab]')
  tabs.forEach((tab,i)=>{
    tab.setAttribute('aria-selected',String(i===index))
    tab.tabIndex=i===index?0:-1
    document.getElementById(tab.getAttribute('aria-controls')).hidden=i!==index
  })
  tabs[index].focus({preventScroll:true})
  if(view.downloads)view.downloads.tab=index
  const section=tabs[index].closest('.handoff')
  const top=Math.max(0,$('main').getBoundingClientRect().top)
  if(section.getBoundingClientRect().top<top)section.scrollIntoView({block:'start'})
}
function handoffKey(event,index){
  const count=event.currentTarget.parentElement.children.length
  const next={ArrowLeft:(index+count-1)%count,ArrowRight:(index+1)%count,Home:0,End:count-1}[event.key]
  if(next===undefined)return
  event.preventDefault()
  selectHandoff(next)
}
function resetPreview(){
  if(window.confirm('Start a new package? This clears your files and settings from this tab.')){
    session.clear()
    location.reload()
  }
}

export {
  clearBuild, saveBuild, downloadSettings, buildDeployment, paintScript, copyText, downloadScript,
  selectHandoff, handoffKey, resetPreview
}
