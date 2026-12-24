import { restartOptions } from '../../engine/options.js'
import { fieldLabel } from './fields.js'
import { esc, table, go, B, guidance } from './html.js'
import { ux, rules, values, events, view } from '../session.js'

const deferAdvice='Intune doesn’t support installations that require user input. Test postponements on a managed device.'
const restartAdvice='The device restarts when the countdown ends. Users may lose unsaved work.'
function displayNames(d){
  return d.apps.map(a=>esc((a.description.trim()?a.description.trim()+' · ':'')+a.name.trim()+'.exe')).join(', ')
}
function closureAdvice(d){
  if(!d.prompt)return 'Apps close without warning. Users may lose unsaved work.'
  return (d.defer?'The countdown starts after the last postponement. '+deferAdvice:'Users may lose unsaved changes when the countdown ends.')
}
function duration(seconds){
  const n=Number(seconds)
  return n%60===0?(n/60)+(n===60?' minute':' minutes'):n+(n===1?' second':' seconds')
}
function planLines(p){
  const lines=[],c=ux.close,verb=p.install?'installs':'uninstalls'
  if(rules.outcomeEvent(p,'start'))lines.push('Windows shows a notification when '+(p.install?'installation':'removal')+' starts.')
  if(p.close){
    if(rules.uxError())lines.push(esc(rules.uxError()))
    else{
      const names=displayNames(c)
      if(p.prompt)lines.push('The full countdown leaves '+duration(rules.remainingSeconds(c))+' for the deployment.')
      if(p.defer)lines.push('If a listed app is open, users can postpone '+(Number(c.times)===1?'once':'up to '+c.times+' times')+'. PSADT waits at least '+duration(c.interval*60)+' before asking again.')
      lines.push(p.prompt?(p.defer?'Once postponements run out, ':'If the apps are running, ')+'PSADT gives users '+duration(c.seconds)+' to close <b>'+names+'</b> before it closes them.':'PSADT closes <b>'+names+'</b> without warning.')
      if(c.block)lines.push('PSADT blocks these apps from reopening until the operation finishes.')
    }
  }else lines.push((p.progress?'':'The app '+verb+' silently. ')+'PSADT leaves running apps open.')
  if(p.progress)lines.push('The app '+verb+' with a progress window'+(ux.progress.top?' above other windows':'')+'.')
  else if(p.close)lines.push('The app '+verb+' without a progress window.')
  if(rules.outcomeEvent(p,'success'))lines.push('Windows confirms success only if no restart is required.')
  if(rules.outcomeEvent(p,'failure'))lines.push('Windows shows an error if the operation fails.')
  if(p.restart)lines.push('If a restart is required, PSADT gives the signed-in user '+duration(ux.restart.seconds)+' before a forced restart. Without a user session, the package skips the countdown and restart.')
  else if(p.manager===restartOptions[0])lines.push('Intune handles restart requests using the return code.')
  else lines.push('The package schedules no restart.'+(p.notices.restart?' Windows tells the user if a restart is required.':''))
  if(p.prompt)lines.push('Auto mode may hide prompts during device setup or when nobody is signed in.')
  if(p.branded)lines.push('Dialogs use the '+ux.brand.style+' style'+(ux.brand.org?' and show '+esc(ux.brand.org):'')+'.')
  return lines
}
function commandTable(){
  return table([],['Install','Uninstall'].map((t,i)=>i&&!rules.removeCommand()?['Uninstall command','Add a removal command in Uninstallation.',go('Edit',3,'link')]:[t+' command','<code id='+t.toLowerCase()+'>'+rules.plan(t).command+'</code>',B('Copy','EZADT.copyText('+(i+1)+')','link','Copy')]))
}
function uxSummary(){
  if(rules.uxError())return esc(rules.uxError())
  if(!ux.close.on&&!ux.progress.on&&!ux.notices.on&&values['Restart behaviour']===restartOptions[0])
    return 'PSADT runs silently. Intune manages restarts.'
  return ['Install','Uninstall'].map(t=>'<b>'+t+' · '+rules.plan(t).mode+'</b><ol class="steps">'+planLines(rules.plan(t)).map(l=>'<li>'+l+'</li>').join('')+'</ol>').join('')
}
function switchControl(id,label,on,handler){
  return '<button type="button" id="'+id+'" class="ux-switch" role="switch" aria-checked="'+on+'" aria-label="'+esc(label)+'" onclick="'+handler+'"><span></span>'+(on?'On':'Off')+'</button>'
}
function renderEvents(){
  const blocked=values['Restart behaviour']!==restartOptions[2]
  const rows=events.map((e,i)=>{
    if(i===3&&blocked)return [e.label,'<span class="muted">'+(values['Restart behaviour']===restartOptions[0]?'Handled by Intune':'PSADT countdown')+'</span>','']
    return [e.label,switchControl('event-'+i,e.label,e.on,'EZADT.toggleEvent('+i+')'),e.on?B('Edit','EZADT.openUX(\'event\','+i+')','link'):'']
  })
  return '<div class="ux-events">'+table(['Event','Notification',''],rows)+'<p class="muted">Windows can hide notifications. A restart request replaces the success message.</p></div>'
}
function summarySection(){
  const p=rules.plan(view.summaryType)
  const tabs=['Install','Uninstall'].map(t=>'<button type="button" id="scope-'+t+'" aria-pressed="'+(t===view.summaryType)+'" onclick="EZADT.setSummary(\''+t+'\',this.id)">'+(t==='Install'?'Installation':'Uninstallation')+'</button>').join('')
  return '<section class="ux-report"><h2>Deployment summary</h2><div class="ux-tabs">'+tabs+'</div><ol class="steps">'+planLines(p).map(l=>'<li>'+l+'</li>').join('')+'</ol>'+
    (rules.uxError()?'':'<details class="commands" '+(view.commandsOpen?'open':'')+' ontoggle="if(this.isConnected)EZADT.setCommandsOpen(this.open)"><summary>View Intune commands</summary>'+commandTable()+'</details>')+'</section>'
}
function experience(){
  const rows=Object.entries(ux).map(([key,item])=>{
    const restart=key==='restart'
    const enabled=restart?rules.plan('Install').restart:item.on
    const control=restart?'<select id="switch-restart" aria-label="Restart behaviour" onchange="EZADT.changeRestart(this)">'+restartOptions.map(x=>'<option '+(x===values['Restart behaviour']?'selected':'')+'>'+x+'</option>').join('')+'</select>':switchControl('switch-'+key,item.label,enabled,"EZADT.toggleUX('"+key+"')")
    const edit=enabled?'<button class="link" id="edit-'+key+'" aria-label="Edit '+item.label.toLowerCase()+'" '+(key==='notices'?'aria-expanded="'+view.eventsOpen+'" onclick="EZADT.toggleEventsPanel(this.id)"':'onclick="EZADT.openUX(\''+key+'\')"')+'>'+(key==='notices'&&view.eventsOpen?'Hide':'Edit')+'</button>':''
    let row='<div class="ux-line">'+fieldLabel(item.label)+control+edit+'</div>'
    if(!enabled)return row
    if(key==='notices'){
      if(view.eventsOpen)row+=renderEvents()
      if(!events.some((e,i)=>e.on&&(i!==3||values['Restart behaviour']===restartOptions[2])))row+=guidance('No events are active. Turn on an event to show a notification.')
    }
    if(restart)row+=guidance('PSADT forces a restart after '+duration(item.seconds)+' if the installer requests one and a user is signed in. Check Intune settings to avoid duplicate prompts.','warning')
    if(key==='close'){
      if(rules.uxError())row+=guidance(rules.uxError(),'error')
      else row+=guidance(closureAdvice(item),'warning')
    }
    if(key==='brand'&&!ux.notices.on&&!rules.plan('Install').branded&&!rules.plan('Uninstall').branded)row+=guidance('Turn on notifications, a progress window or a prompt to show your branding.')
    return row
  }).join('')
  return '<div class="ux-page">'+rows+summarySection()+'</div>'
}

export { displayNames, closureAdvice, duration, uxSummary, experience, restartAdvice }
