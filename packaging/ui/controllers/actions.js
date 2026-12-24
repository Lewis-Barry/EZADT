import { $ } from '../dom.js'
import { guidance } from '../render/html.js'
import { stageCard } from '../render/stages.js'
import { draft, stages } from '../session.js'

function revealAction(element){
  if(!element?.isConnected)return
  element.scrollIntoView({block:'nearest',inline:'nearest'})
}
function refreshStage(s,focus){
  const section=$('#stage'+s)
  section.innerHTML=stageCard(s)
  const target=section.querySelector(focus)||section.querySelector('summary')||section.querySelector('button')
  target.focus()
  if(draft().stages[s].editing)revealAction(section.querySelector('form'))
}
function editAction(s,index,kind='command'){
  stages.editAction(s,index,kind)
  refreshStage(s,'textarea,select,input')
}
function changeAction(s,el){
  stages.changeAction(s,el.name,el.value)
  $('#actionError'+s).innerHTML=''
}
function endAction(s,index){
  refreshStage(s,index>=0?'li:nth-child('+(index+1)+') .link':'.stage-picker summary')
}
function cancelAction(s){
  const index=draft().stages[s].editing.index
  stages.cancelAction(s)
  endAction(s,index)
}
function saveAction(s){
  const {error,index}=stages.saveAction(s)
  if(error){
    const [name,message]=error
    $('#actionError'+s).innerHTML=guidance(message,'error')
    $('#stage'+s+' [name="'+name+'"]').focus()
    revealAction($('#stage'+s+' form'))
    return
  }
  endAction(s,index)
}
function moveAction(s,i,delta){
  const next=stages.moveAction(s,i,delta)
  if(next==null)return
  refreshStage(s,'li:nth-child('+(next+1)+') .link')
}
function removeAction(s,i){
  const next=stages.removeAction(s,i)
  refreshStage(s,'li:nth-child('+next+') .link')
}

export { revealAction, editAction, changeAction, cancelAction, saveAction, moveAction, removeAction }
