import { MAX_PROJECT } from '../../core.js'
import { restartOptions, detectionSettings, toolkitVersion } from '../../engine/options.js'
import { preview, detectionSummary } from './detection.js'
import { closureAdvice, duration, uxSummary } from './experience.js'
import { fieldLabel } from './fields.js'
import { esc, I, note, table, guidance, B, titles, go, app, v, highlightScript } from './html.js'
import { returnCodeTable } from './install.js'
import { customCodes } from './summary.js'
import { warningMessages, silentNote, architectureNote, upgradeReview } from './sources.js'
import { installationSummary } from './stages.js'
import { view, rules, ux, values, method, currentProject, draft, active, files } from '../session.js'

function handoffRows(rows){
  return '<dl>'+rows.map(([label,value,id])=>{
    const content=id?'<code id="'+id+'">'+esc(value)+'</code>':'<span>'+esc(value)+'</span>'
    return '<div class="handoff-row"><dt>'+esc(label)+'</dt><dd class="copy-line">'+content+
      '<button class="link" aria-label="Copy '+esc(label.toLowerCase())+'" onclick="EZADT.copyText(null,this)">'+I('Copy')+'Copy</button></dd></div>'
  }).join('')+'</dl>'
}
function handoffAdvice(){
  const snapshot=view.downloads?.plan
  const plans=snapshot?.request.deployment.plans??['Install','Uninstall'].map(rules.plan),p=plans[0]
  const close=snapshot?.close??ux.close
  const restarts=p.manager===restartOptions[0]
  let text=''
  if(!restarts)text+=note('Check that the installer suppresses automatic restarts. '+(p.restart?'PSADT starts the countdown when a restart is required and a user is signed in.':'Check device policy for scheduled restarts.'))
  text+='<h3>Return codes</h3>'+table(['Return code','Intune result'],(snapshot?.codes??rules.returnCodeRows()).map(([code,result])=>[
    '<div class="copy-line"><code>'+code+'</code><button class="link" aria-label="Copy return code '+code+'" onclick="EZADT.copyText(null,this)">'+I('Copy')+'Copy</button></div>',result]))
  if(close.on)text+=guidance(closureAdvice(close),'warning')
  if(plans.some(x=>x.defer))text+='<h3>Postponement</h3>'+
    '<p>Intune retries up to three times, five minutes apart. PSADT waits at least '+duration(close.interval*60)+' before it can prompt again. Check whether the installer also returns 1602 for cancellation.</p>'
  return text
}

function troubleshooting(){
  const folder=values['Install behaviour']==='System'?'%WinDir%\\Logs\\Software':'%ProgramData%\\Logs\\Software'
  return '<details class="fold"><summary>'+I('Chevron Right')+'Logs and troubleshooting</summary><p>Default log folder</p><code>'+esc(folder)+'</code><p>Check the last failed action in the PSADT log.'+(method()==='msi'?' Check the MSI log in the same folder for installer errors.':'')+' If installation succeeds but detection fails, check the rule under the same account that ran the installer.</p></details>'
}
function outputPreview(){
  const file=(icon,title,name,button,handler)=>
    '<article class="file-tile available"><div class="tile-head">'+I(icon)+'<h2>'+title+'</h2></div>'+
      '<p class="file-name">'+esc(name).replaceAll('_','_<wbr>')+'</p><div class="file-action">'+
      B('Download '+button,handler,button==='.intunewin'?'primary':'outline','Arrow Download')+'</div></article>'
  const warning=view.downloads.plan.projectSize>MAX_PROJECT||view.downloads.sourceSize>MAX_PROJECT?
    guidance('This project is too large to reopen. Remove unused files and rebuild to bring it below 2 GiB.','warning'):''
  return warning+'<div class="download-files">'+file('Box','Intune package',view.downloads.plan.name+'.intunewin','.intunewin',"EZADT.saveBuild('package')")+
    file('Code','Detection script',view.downloads.plan.detector.name,'.ps1','EZADT.downloadScript()')+file('Folder','PSADT source',view.downloads.plan.name+'.zip','.zip',"EZADT.saveBuild('source')")+'</div>'
}
function handoffTabs(){
  const selected=view.downloads?.tab??0
  const sections=[
    ['App information',handoffRows(view.downloads?.plan.app??rules.intuneAppFields())],
    ['Program',handoffRows(view.downloads?.plan.program??rules.programFields())+handoffAdvice()],
    ['Detection rules',handoffRows(detectionSettings)+'<details class="fold"><summary>'+I('Chevron Right')+'View detection script</summary>'+preview()+'</details>']
  ]
  const tabs=sections.map(([title],i)=>'<button role="tab" id="handoff-tab-'+i+'" aria-controls="handoff-panel-'+i+'" aria-selected="'+(selected===i)+'" tabindex="'+(selected===i?0:-1)+'" onclick="EZADT.selectHandoff('+i+')" onkeydown="EZADT.handoffKey(event,'+i+')">'+title+'</button>')
  const panels=sections.map(([,body],i)=>'<div role="tabpanel" id="handoff-panel-'+i+'" aria-labelledby="handoff-tab-'+i+'" '+(selected===i?'':'hidden')+'>'+body+'</div>')
  return '<div class="ux-tabs" role="tablist" aria-label="Intune settings">'+tabs.join('')+'</div>'+panels.join('')
}
function downloadPage(){
  const issues=rules.downloadIssues()
  if(issues.length)return '<h2>Incomplete settings</h2><ul class="fix-list">'+issues.map(({step,reason})=>
    '<li><div><b>'+titles[step]+'</b><p>'+esc(reason)+'</p></div>'+go('Edit',step,'link')+'</li>').join('')+'</ul>'
  return (currentProject.upgrade&&!view.downloads?warningMessages(rules.upgradeWarnings()):'')+(view.downloads?'':silentNote())+buildPanel()+'<section class="handoff"><div class="handoff-heading"><h2>Intune settings</h2>'+
    (view.downloads?B('Download settings (.txt)','EZADT.downloadSettings()','link','Arrow Download'):'')+'</div>'+
    handoffTabs()+packageDetails()+'</section>'
}
function reviewButton(){
  const issue=rules.downloadIssues()[0]
  if(view.downloads&&!issue)return go('View downloads',7,'primary')
  return issue?go(issue.step===4?'Fix detection':'Edit '+titles[issue.step].toLowerCase(),issue.step,'primary'):B('Create package','EZADT.buildDeployment()','primary')
}
function reviewChecks(){
  if(!draft())return guidance('Choose a target file in Installation.','error')
  let text=''
  const issue=rules.downloadIssues()[0]
  if(issue)text+=guidance(issue.reason,'error')
  return text+silentNote()+architectureNote()
}

function intuneNotificationAdvice(){
  const intuneRestarts=values['Restart behaviour']===restartOptions[0]
  const goal=intuneRestarts?'keep only restart alerts':'silence Intune alerts'
  const option=intuneRestarts?'Show toast notifications for computer restarts':'Hide all toast notifications'
  return note('<span>To '+goal+', set <strong>End user notifications</strong> to <strong>'+option+'</strong> in each Intune app assignment.</span>')
}
function packageReview(result){
  const rows=[active.map(i=>esc(files[i])).join(', '),app()+(values.Publisher.trim()?' · '+v('Publisher'):'')+' · '+v('Architecture')+' · '+v('Install behaviour')+'<div class=package-output>'+result+'</div>',
    installationSummary(),
    installationSummary(2),
    detectionSummary(),uxSummary()+intuneNotificationAdvice()]
  return reviewChecks()+upgradeReview()+table(['Section','Configuration',''],rows.map((x,i)=>[fieldLabel(titles[i]),x,go('Edit',i,'link')]),'summary')+
    (customCodes()&&!rules.codeError()?returnCodeTable():'')+troubleshooting()
}
function buildPanel(){
  if(view.downloads)return outputPreview()
  return '<section id="buildPanel"><h2>'+esc(rules.packageName())+'.intunewin</h2>'+
    '<div role="status" id="buildStatus"></div><progress id="buildProgress" aria-label="Packaging progress" max="100" hidden></progress>'+
    '<div class="bar">'+B('Create package','EZADT.buildDeployment()','primary','Box')+
    '<button hidden class="link" onclick="EZADT.clearBuild();EZADT.show(7)">Cancel</button></div></section>'
}
function packageDetails(){
  if(!view.downloads)return ''
  return '<details class="fold"><summary>'+I('Chevron Right')+'Package details</summary>'+
    '<p>PSAppDeployToolkit '+toolkitVersion+' · '+(view.downloads.size/1048576).toFixed(2)+' MiB</p><h3>SHA-256</h3><pre>'+view.downloads.sha256+'</pre></details>'+
    '<details class="fold"><summary>'+I('Chevron Right')+'View deployment script</summary><pre class="powershell" id="deploymentScript" tabindex="0">'+highlightScript(view.downloads.script)+'</pre></details>'
}

export { outputPreview, downloadPage, reviewButton, packageReview, buildPanel }
