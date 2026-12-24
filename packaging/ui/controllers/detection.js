import { show, markUpdates } from './navigation.js'
import { detectionReport, suggestedRule, cleanupNote } from '../render/detection.js'
import { $ } from '../dom.js'
import { highlightScript } from '../render/html.js'
import { content } from '../render/screens.js'
import { settings, view, rules, currentProject } from '../session.js'

function useSuggestion(){
  if(settings.useSuggestion())show(view.page)
}
function setDetectionOpen(open){view.advancedOpen=open}
function editPath(i,value){
  settings.editPath(i,value)
  editDetection()
}
function refreshDetection(key){
  const main=$('main'),top=main.scrollTop
  if(main.querySelector('#advanced')?.open)view.advancedOpen=true
  main.innerHTML=content(view.page)
  if(key)main.querySelector('[data-key="'+key+'"]')?.focus({preventScroll:true})
  main.scrollTop=top
  markUpdates()
}
function editDetection(){
  const error=rules.detectionError()
  if(view.page===4){
    $('#report').innerHTML=detectionReport()
    $('#suggestion').innerHTML=suggestedRule()
    $('#cleanup').innerHTML=cleanupNote()
    const check=$('#copyCheck')
    if(check)check.hidden=!rules.isCopiedFileRule()
  }
  $('#ps').innerHTML=highlightScript()
  $('#ps').hidden=!!error
  $('#scriptError').textContent=error
  document.querySelectorAll('.script-actions button').forEach(b=>b.disabled=!!error)
}
function toggleRegistry(i,on){
  settings.toggleRegistry(i,on)
  refreshDetection('reg'+i)
}
function toggleRoot(i,on){
  settings.toggleRoot(i,on)
  refreshDetection('root'+i)
}
function addPath(){
  view.advancedOpen=true
  settings.addPath()
  refreshDetection()
  $('#path'+(currentProject.extraPaths.length-1)).focus()
}
function removePath(i){settings.removePath(i);refreshDetection()}
function restoreDetection(){
  settings.restoreDetection()
  refreshDetection()
  $('#advanced summary').focus()
}

export {
  useSuggestion, setDetectionOpen, editPath, refreshDetection, editDetection, toggleRegistry,
  toggleRoot, addPath, removePath, restoreDetection
}
