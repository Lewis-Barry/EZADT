import { closeMessage } from '../../engine/defaults.js'
import { applies, brandingIssue } from '../../engine/options.js'
import { closePanel } from './navigation.js'
import {
  processTable, uxFields, uxPreview, operationPicker, samplePicker, experienceDialog
} from '../render/dialogs.js'
import { content } from '../render/screens.js'
import { $ } from '../dom.js'
import { view, settings, values, ux, events, rules } from '../session.js'

function syncProcessEditor(){
  const d=view.editor.data
  settings.syncCloseDefaults(d)
  const message=$('[data-ux="message"]')
  if(message&&!d.messageEdited)message.value=d.message
  paintUX()
}
function restoreCloseField(key){
  const d=view.editor.data
  if(key==='message'){
    d.messageEdited=false
    syncProcessEditor()
    $('[data-ux="message"]').focus()
    return
  }
  const primary=d.apps.find(a=>a.primary)
  if(primary){
    primary.nameEdited=false
    primary.descriptionEdited=false
  }else d.apps.unshift({primary:true})
  rebuildProcesses(0)
}
function editProcess(i,key,value){
  const a=view.editor.data.apps[i]
  a[key]=value
  if(key==='name')$('#app-name-'+i).setAttribute('aria-invalid',String(!value.trim()))
  if(a.primary)a[key+'Edited']=value!==(key==='name'?'':values.Name.trim())
  syncProcessEditor()
}
function rebuildProcesses(i){
  syncProcessEditor()
  $('#processTable').innerHTML=processTable()
  $(i<0?'#addApp':'#app-name-'+i).focus()
}
function addProcess(){
  const apps=view.editor.data.apps
  apps.push({name:'',description:''})
  rebuildProcesses(apps.length-1)
}
function removeProcess(i){
  const apps=view.editor.data.apps
  apps.splice(i,1)
  rebuildProcesses(Math.min(i,apps.length-1))
}

function refreshUX(id){
  const main=$('main'),y=main.scrollTop
  main.innerHTML=content(5)
  if(id)$('#'+id)?.focus({preventScroll:true})
  main.scrollTop=y
}
function toggleEvent(i){settings.toggleEvent(i);refreshUX('event-'+i)}
function toggleUX(key){
  settings.toggleUX(key)
  if(key==='notices')view.eventsOpen=ux[key].on
  refreshUX('switch-'+key)
}

function setSummary(type,id){view.summaryType=type;refreshUX(id)}
function setCommandsOpen(open){view.commandsOpen=open}
function toggleEventsPanel(id){view.eventsOpen=!view.eventsOpen;refreshUX(id)}
function changeRestart(el){settings.restart(el.value);refreshUX(el.id)}
function previewTheme(){view.editor.dark=!view.editor.dark;paintUX()}
function previewOperation(index){view.editor.removal=index===1;paintUX()}
function previewSample(value){view.editor.sample=value;paintUX()}
function changeUX(el){
  const k=el.dataset.ux
  view.editor.data[k]=el.type==='checkbox'?el.checked:el.value
  if(view.editor.key==='brand')$('#uxError').textContent=''
  if(view.editor.key==='close'&&k==='message')view.editor.data.messageEdited=el.value!==closeMessage(view.editor.data)
  if(['style','logo','darkLogo','prompt','defer','scope','useDefault'].includes(k)){
    $('#uxFields').innerHTML=uxFields()
    $('[data-ux="'+k+'"]').focus({preventScroll:true})
  }
  paintUX()
}
function setAccent(el){
  if(!/^#[a-f0-9]{6}$/i.test(el.value))return
  view.editor.data.accent=el.value
  $(el.id==='hex'?'.ux-input input[type=color]':'#hex').value=el.value
  paintUX()
}
async function loadUXImage(input,key){
  const file=input.files[0],current=view.editor
  if(!file)return
  const button=$('#saveUXButton')
  current.pending++
  button.disabled=true
  try{
    if(file.type!=='image/png'||file.size>2097152)throw Error()
    const img=new Image()
    const url=URL.createObjectURL(file)
    try{img.src=url;await img.decode()}finally{URL.revokeObjectURL(url)}
    const data=await new Promise((resolve,reject)=>{
      const reader=new FileReader()
      reader.onload=()=>resolve(reader.result)
      reader.onerror=reject
      reader.readAsDataURL(file)
    })
    if(view.editor!==current||!input.isConnected)return
    current.data[key]=data
    $('#uxError').textContent=''
    if(key==='dark')current.dark=true
    if(key==='light')current.dark=false
    paintUX()
  }catch{
    if(view.editor===current&&input.isConnected){
      input.value=''
      $('#uxError').textContent='The image could not load. Choose a PNG up to 2 MiB.'
    }
  }finally{current.pending--;button.disabled=!!current.pending}
}
function paintUX(){
  $('#uxError').textContent=''
  const {key,data:d}=view.editor
  const samples=key==='restart'?['User signed in','Nobody signed in']:key==='close'&&d.prompt&&d.defer&&(d.scope!=='Both'||applies(d.deferScope,view.editor.removal?'Uninstall':'Install'))?['Postponements available','No postponements left']:key==='progress'&&d.scope==='Both'?['Installation','Uninstallation']:[]
  if(!samples.includes(view.editor.sample))view.editor.sample=samples[0]
  const operation=$('#uxOperation')
  if(key==='close'){
    const both=d.scope==='Both'&&d.prompt
    if(both&&!operation.innerHTML)operation.innerHTML=operationPicker()
    if(!both){operation.innerHTML='';view.editor.removal=false}
  }
  const sample=$('#uxSample')
  const options=samples.join('|')
  if(sample.getAttribute('data-options')!==options){
    sample.setAttribute('data-options',options)
    sample.innerHTML=samplePicker(samples)
  }
  $('#uxLive').className='ux-stage '+(view.editor.dark?'ux-dark':'')
  $('#uxLive').innerHTML=uxPreview()
  $('#previewTheme').textContent=view.editor.dark?'Preview light mode':'Preview dark mode'
}
function openUX(key,index){
  const d=$('dialog'),item=key==='event'?events[index]:ux[key]
  view.editor={key,index,data:structuredClone(item),dark:document.documentElement.dataset.theme==='dark',pending:0}
  d.classList.add('ux-pane')
  d.setAttribute('aria-labelledby','uxTitle')
  d.innerHTML=experienceDialog(key,item)
  d.addEventListener('close',()=>{view.editor=null;d.innerHTML='';d.classList.remove('ux-pane');d.removeAttribute('aria-labelledby')},{once:true})
  paintUX()
  d.showModal()
}
function saveUX(event){
  event.preventDefault()
  const {key,data:d,index,pending}=view.editor
  if(pending)return
  if(key==='close'){
    const issue=rules.processIssue(d.apps,d)
    if(issue){
      $('#uxError').textContent=issue.error
      $(issue.index===undefined?'#addApp':'#app-name-'+issue.index).focus()
      return
    }
  }
  if(key==='close'&&rules.timingIssue(d)){
    $('#uxError').textContent=rules.timingIssue(d)
    return
  }
  for(const input of document.querySelectorAll('#uxFields [required]')){
    if(!input.value.trim()){input.focus();$('#uxError').textContent='Enter a value before saving.';return}
  }
  if(key==='brand'&&/[$`]/.test(d.org)){
    $('#uxError').textContent='Remove dollar signs and backticks from the organisation name.';return
  }
  if(key==='brand'&&brandingIssue(d)){
    $('#uxError').textContent=brandingIssue(d);return
  }
  settings.saveExperience(key,index,d)
  closePanel()
  refreshUX(key==='event'?'event-'+index:'edit-'+key)
}

export {
  restoreCloseField, editProcess, addProcess, removeProcess, toggleEvent, toggleUX, setSummary,
  setCommandsOpen, toggleEventsPanel, changeRestart, previewTheme, previewOperation, previewSample,
  changeUX, setAccent, loadUXImage, openUX, saveUX
}
