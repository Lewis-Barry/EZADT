import { applyOptions, applies, deploymentLogo } from '../../engine/options.js'
import { toolkitIcon } from '../assets.js'
import { displayNames, closureAdvice, restartAdvice, duration } from './experience.js'
import { fieldLabel } from './fields.js'
import { esc, I, guidance, v } from './html.js'
import { view, values, ux } from '../session.js'

// The dark variant only applies to dialogs, never to the tray.
const logoChoices=['PSADT default','Upload company logo']
function restoreCloseButton(key,label){
  return '<button type="button" class="link restore-close" onclick="EZADT.restoreCloseField(\''+key+'\')">'+label+'</button>'
}
function processTable(){
  const rows=view.editor.data.apps.map((a,i)=>{
    const input=(key,label)=>'<input '+(key==='name'?'aria-required="true" aria-invalid="'+(!a.name.trim())+'" ':'')+'id="app-'+key+'-'+i+'" aria-label="'+label+', row '+(i+1)+'" value="'+esc(a[key])+'" maxlength="150" placeholder="'+(key==='name'?'Process name':'Automatic')+'" oninput="EZADT.editProcess('+i+',\''+key+'\',this.value)">'
    return '<tr><td>'+input('name','Process name')+'</td><td>'+input('description','Display name')+'</td><td><button type="button" title="Remove application" aria-label="Remove application from row '+(i+1)+'" onclick="EZADT.removeProcess('+i+')">'+I('Delete')+'</button></td></tr>'
  }).join('')
  return '<table class="apps-grid" aria-label="Applications to close"><thead><tr><th>'+fieldLabel('Process name')+'</th><th>'+fieldLabel('Display name','-app')+'</th><th></th></tr></thead><tbody>'+rows+'</tbody></table>'+
    '<small>'+(rows?'Check process names in Task Manager. Omit .exe. Leave the display name blank to use the Windows description.':'Select Add application to list the apps to close.')+'</small>'+
    '<div class="row app-tools"><button type="button" class="link" id="addApp" onclick="EZADT.addProcess()">'+I('Add')+'Add application</button>'+restoreCloseButton('process','Restore primary app')+'</div>'
}
function expandMessage(s){
  const tokens={AppName:values.Name,AppVersion:values.Version,Publisher:values.Publisher}
  return esc(s.replace(/\{(AppName|AppVersion|Publisher)\}/g,(_,k)=>tokens[k]))
}
function uxControl(label,key,type='text',max=86400){
  const value=view.editor.data[key]
  const attrs=' data-ux="'+key+'" oninput="EZADT.changeUX(this)"'
  let input
  if(Array.isArray(type))input='<select'+attrs+'>'+type.map(s=>'<option '+(s===value?'selected':'')+'>'+s+'</option>').join('')+'</select>'
  else if(type==='message')input='<textarea required maxlength="500"'+attrs+'>'+esc(value)+'</textarea>'
  else if(type==='check')input='<input type="checkbox" '+(value?'checked':'')+attrs+'>'
  else input='<input '+(key==='org'?'':'required ')+'type="'+type+'" '+(type==='number'?'min="1" max="'+max+'"':'maxlength="120"')+' value="'+esc(value)+'"'+attrs+'>'
  return '<label class="ux-input '+(type==='check'?'ux-check':'')+'">'+fieldLabel(label,'-editor')+input+'</label>'
}
function uploadUX(key,label){
  return '<label class="ux-input">'+label+'<input type="file" accept="image/png" onchange="EZADT.loadUXImage(this,\''+key+'\')"></label>'+(view.editor.data[key]?'<small>PNG selected</small>':'')
}
function uxFields(){
  const {key,data:d}=view.editor,f=uxControl
  let html=''
  if(key==='event')html=f('Notification title','title')+f('Notification message','message','message')+f('Notification icon','icon',['Information','Warning','Error','None'])
  if(key==='progress'){
    html=f('Apply to','scope',applyOptions)
    if(applies(d.scope,'Install'))html+=f('Installation message','message','message')
    if(applies(d.scope,'Uninstall'))html+=f('Uninstallation message','remove','message')
    html+=f('Show version','version','check')+f('Keep window on top','top','check')
  }
  if(key==='restart')html=f('Restart message','message','message')+f('Restart countdown (seconds)','seconds','number')
  if(key==='close'){
    html=f('Apply to','scope',applyOptions)+'<div id="processTable">'+processTable()+'</div>'+f('Block reopening','block','check')+f('Prompt before closing','prompt','check')
    if(d.prompt){
      html+=f('Closure message','message','message')+restoreCloseButton('message','Restore default message')+f('Closure countdown (seconds)','seconds','number')+f('Allow postponement','defer','check')
      if(d.defer){
        if(d.scope==='Both')html+=f('Postponement scope','deferScope',applyOptions)
        html+=f('Maximum postponements','times','number',99)+f('Time between prompts (minutes)','interval','number',1440)
        html+='<p>Intune retries up to three times, five minutes apart. After the last retry, installation waits for another evaluation.</p>'
      }
    }
    html+=guidance(closureAdvice(d),'warning')
  }

  if(key==='brand'){
    html=f('Organisation name','org')+f('Dialog style','style',['Fluent','Classic'])
    html+=f('PSADT logo','logo',logoChoices)+
      '<p class="muted">'+(d.style==='Fluent'?'Fluent dialogs and the notification tray use this logo.':'The notification tray uses this logo. Classic dialogs use the banner.')+'</p>'
    if(d.logo==='Upload company logo'){
      html+=uploadUX('light','Company logo (PNG, up to 2 MiB)')
      if(d.style==='Fluent')html+=f('Dark logo','darkLogo',['Use company logo','Upload PNG'])+
        (d.darkLogo==='Upload PNG'?uploadUX('dark','Dark logo (PNG, up to 2 MiB)'):'')
    }
    if(d.style==='Fluent')html+=
      f('Use default accent','useDefault','check')+(d.useDefault?'':'<div class="ux-input">'+fieldLabel('Accent colour','-editor')+'<div class="row"><input type="color" aria-label="Choose accent colour" value="'+d.accent+'" oninput="EZADT.setAccent(this)"><input aria-label="Hex colour" id="hex" value="'+d.accent+'" required pattern="#[a-fA-F0-9]{6}" maxlength="7" oninput="EZADT.setAccent(this)"></div></div>')
    else html+='<div>'+fieldLabel('Classic banner','-editor')+uploadUX('banner','Banner file (450 × 50)')+'</div>'
    return html
  }
  if(key!=='close'||d.prompt)html+='<p class="muted">Use {AppName}, {AppVersion} or {Publisher} in the text.</p>'
  if(key==='restart')html+=guidance(restartAdvice,'warning')
  return html
}
function closePreview(d,classic,head,picture,org,msg,accent,ink){
  const removal=d.scope==='Uninstallation only'||(d.scope==='Both'&&view.editor.removal)
  const defer=d.defer&&(d.scope!=='Both'||applies(d.deferScope,removal?'Uninstall':'Install'))
  const available=defer&&view.editor.sample!=='No postponements left'
  const list=d.apps.filter(a=>a.name.trim()).map(a=>{
    const exe=esc(a.name.trim().replace(/\.exe$/i,''))+'.exe'
    const label=esc(a.description.trim())
    return '<li>'+I(a.primary?'Apps':'Window Apps')+'<div><b>'+(label||exe)+'</b>'+(label?'<small>'+exe+'</small>':'')+'</div></li>'
  }).join('')
  const heading=classic?head+'<b>'+v('Name')+'</b>':'<div class="close-heading">'+picture+'<div><b>'+v('Name')+' '+v('Version')+'</b><small>'+org+' · '+(removal?'App removal':'App installation')+'</small></div></div>'
  const actions='<div class="ux-buttons"><span>Close apps and '+(removal?'uninstall':'install')+'</span>'+(available?'<span>Postpone</span>':'')+'</div>'
  const countdown=available?'':'<div class="close-stat">'+I('Timer')+'<span>Apps close in</span><b>'+duration(d.seconds)+'</b></div>'
  const remaining=defer?'<div class="close-stat">'+I('Clock')+'<span>Remaining postponements</span><b>'+(available?esc(d.times):'0')+'</b></div>':''
  return '<div class="ux-window close-window '+(classic?'ux-classic':'ux-fluent')+'" style="--brand:'+accent+';--ink:'+ink+'">'+heading+
    '<div class="close-content"><div class="ux-msg">'+msg+'</div>'+(list?'<ul class="app-list">'+list+'</ul>':'<small>Enter a process name to preview the app.</small>')+countdown+remaining+'</div>'+actions+'</div>'
}

function uxPreview(){
  const {key,data:d,dark}=view.editor
  const brand=key==='brand'?{...d,on:true}:ux.brand
  const custom=key==='brand'||brand.on
  const classic=custom&&brand.style==='Classic'
  const accent=custom&&!classic&&!brand.useDefault?brand.accent:'#0078d4'
  const org=custom&&brand.org.trim()?esc(brand.org):'PSAppDeployToolkit'
  const parts=accent.slice(1).match(/../g).map(c=>parseInt(c,16)/255).map(c=>c<=.04045?c/12.92:((c+.055)/1.055)**2.4)
  const ink=parts[0]*.2126+parts[1]*.7152+parts[2]*.0722>.179?'#000':'#fff'
  const msg=key==='close'&&!d.messageEdited?esc(d.message):expandMessage(d.message||'')
  if(key==='restart'&&view.editor.sample==='Nobody signed in'){
    return '<div class="ux-window">The package skips the countdown and leaves the device running.</div>'
  }
  if(key==='event'){
    const icon={Information:'Info',Warning:'Warning',Error:'Error Circle'}[d.icon]
    const tray=deploymentLogo(brand)||toolkitIcon
    return '<div class="ux-window ux-toast"><div class="row ux-title"><img alt="" src="'+tray+'">'+org+'<span class="right row">'+I('More Horizontal')+I('Dismiss')+'</span></div><div class="ux-body">'+(icon?'<span class="ux-symbol '+d.icon+'">'+I(icon)+'</span>':'')+'<div><b>'+expandMessage(d.title)+'</b><div class="ux-msg">'+msg+'</div></div></div></div>'
  }
  if(key==='close'&&!d.prompt)return '<div class="ux-window">'+(displayNames(d)?'Windows closes <b>'+displayNames(d)+'</b> without showing a prompt.':'Add an application to preview the closure.')+'</div>'
  const picture='<img alt="" src="'+(deploymentLogo(brand,dark)||toolkitIcon)+'">'
  const head=classic?(brand.banner?'<img class="ux-banner" alt="" src="'+brand.banner+'">':'<div class="ux-legacy">'+org+'</div>'):'<div class="row ux-identity">'+picture+org+'</div>'
  if(key==='close')return closePreview(d,classic,head,picture,org,msg,accent,ink)
  const progress=key==='brand'||key==='progress'
  const title=v('Name')+(progress&&(key==='brand'?ux.progress.version:d.version)?' '+v('Version'):'')
  const progressData=key==='brand'?ux.progress:d
  const removal=progressData.scope===applyOptions[1]||(progressData.scope==='Both'&&view.editor.sample==='Uninstallation')
  const message=progress?expandMessage(removal?progressData.remove:progressData.message):msg
  let content='<b>'+title+'</b><div class="ux-msg">'+message+'</div>'
  if(progress)content+='<div class="ux-track"><div></div></div>'
  else{
    content+='<div class="ux-count">Device restarts in '+duration(d.seconds)+'.</div><div class="ux-buttons"><span>Hide</span><span>Restart now</span></div>'
  }
  return '<div class="ux-window '+(classic?'ux-classic':'')+'" style="--brand:'+accent+';--ink:'+ink+'">'+head+content+'</div>'
}

function operationPicker(){
  return '<label>Preview action<select onchange="EZADT.previewOperation(this.selectedIndex)"><option>Installation</option><option>Uninstallation</option></select></label>'
}
function samplePicker(samples){
  return samples.length?'<label>Preview state<select onchange="EZADT.previewSample(this.value)">'+samples.map(s=>'<option>'+s+'</option>').join('')+'</select></label>':''
}
function experienceDialog(key,item){
  return '<form onsubmit="event.preventDefault();EZADT.saveUX(event)"><div class="row ux-heading"><h1 id="uxTitle">'+item.label+'</h1><button type="button" class="right" aria-label="Close" onclick="EZADT.closePanel()">'+I('Dismiss')+'</button></div>'+
    '<div class="ux-layout"><div id="uxFields">'+uxFields()+'</div><section class="ux-sample"><div class="row"><b>'+(key==='event'?'Windows 11 preview':'Dialog preview')+'</b><button type="button" class="link right" id="previewTheme" onclick="EZADT.previewTheme()"></button></div><div id="uxOperation"></div><div id="uxSample"></div><div id="uxLive"></div><small class="muted">'+(key==='event'?'Windows controls the layout and may hide the icon.':key==='close'?'Sample icons. Windows supplies app icons and any missing descriptions on the device.':key==='brand'?'Branding applies to PSADT dialogs. Windows controls notifications.':'')+'</small></section></div>'+
    '<div class="ux-save"><div id="uxError" role="alert"></div><div class="row"><button class="primary" id="saveUXButton" type="submit">Save changes</button><button type="button" class="outline" onclick="EZADT.closePanel()">Cancel</button></div></div></form>'
}

export { processTable, uxFields, uxPreview, operationPicker, samplePicker, experienceDialog }
