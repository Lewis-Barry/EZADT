import { applies, restartOptions, codeKeys, codeList, codeDefaults, codeTypes } from './options.js'

function experienceRules(input, identity, installationRules, removalRules){
  const {values, files, active, ux, events}=input
  const {draft, method, removal}=identity
  const {installCommand}=installationRules
  const {removeCommand}=removalRules

  function processConflict(apps,close){
    const blocked=new Set(['msiexec','powershell','pwsh','cmd','invoke-appdeploytoolkit'])
    const target=file=>{if(file&&/\.exe$/i.test(file))blocked.add(file.split('\\').pop().slice(0,-4).toLowerCase())}
    if(applies(close.scope,'Install')&&['exe','custom'].includes(method()))target(files[input.primary])
    const commands=[]
    if(applies(close.scope,'Install')&&method()==='custom')commands.push(installCommand())
    if(applies(close.scope,'Uninstall')&&removal()?.choice===4)commands.push(removeCommand())
    for(const command of commands){
      const executable=command.trim().match(/^(?:"([^"]+\.exe)"|([^\s"]+\.exe))(?:\s|$)/i)
      if(executable)target(executable[1]||executable[2])
      for(const i of active)if(command.toLowerCase().includes(files[i].split('\\').pop().toLowerCase()))target(files[i])
    }
    if(applies(close.scope,'Uninstall')&&removal()?.choice===2)target(files[removal().files[2]])
    const index=apps.findIndex(a=>blocked.has(a.name.trim().toLowerCase()))
    if(index>=0)return {index,error:'The deployment uses '+apps[index].name.trim()+'.exe. Remove it from the list of apps to close.'}
  }
  function remainingSeconds(close){
    const minutes=method()==='copy'?60:Number(draft()?.options['Timeout (minutes)']||60)
    return minutes*60-Number(close.seconds)
  }
  function timingIssue(close){
    if(!close.on||!close.prompt)return ''
    if(remainingSeconds(close)<=0)return 'The close countdown reaches the Intune timeout. Shorten it or increase the timeout in Installation.'
    if(close.defer&&Number(close.interval)>5)return 'Intune retries after five minutes. Set the interval to five minutes or less.'
    if(close.defer&&Number(close.times)>3)return 'Intune allows three retries. Set three postponements or fewer.'
    return ''
  }

  function processIssue(apps,close=ux.close){
    if(!apps.length)return {missingName:true,error:'Select Add application and enter a process name.'}
    const seen=new Set()
    for(const [index,app] of apps.entries()){
      const name=app.name.trim()
      if(!name)return {index,missingName:true,error:'Enter the process name from Task Manager in row '+(index+1)+'.'}
      if(/[,\\/:*?"<>|]/.test(name)||/\.exe$/i.test(name))return {index,error:'In row '+(index+1)+', enter one process name without a path or .exe.'}
      if(seen.has(name.toLowerCase()))return {index,error:'Row '+(index+1)+' repeats a process. Change the name or remove the row.'}
      seen.add(name.toLowerCase())
    }
    return processConflict(apps,close)
  }
  function uxError(){
    if(!ux.close.on)return ''
    const issue=processIssue(ux.close.apps)
    if(issue?.missingName)return 'The process name is required, edit details.'
    return issue?.error||timingIssue(ux.close)
  }

  function plan(type){
    const install=type==='Install',c=ux.close,p=ux.progress
    const close=c.on&&applies(c.scope,type),prompt=close&&c.prompt
    const defer=prompt&&c.defer&&(c.scope!=='Both'||applies(c.deferScope,type))
    const progress=p.on&&applies(p.scope,type)
    const manager=values['Restart behaviour'],restart=manager===restartOptions[1]
    const mode=prompt?'Auto':progress||restart?'NonInteractive':'Silent'
    const start=install?0:4
    const enabled=i=>ux.notices.on&&events[i].on
    const notices={start:enabled(start),success:enabled(start+1),failure:enabled(start+2),restart:enabled(3)&&manager===restartOptions[2]}
    return {type,install,close,prompt,defer,progress,manager,restart,mode,notices,
      command:'Invoke-AppDeployToolkit.exe -DeploymentType '+type+' -DeployMode '+mode,
      branded:ux.brand.on&&(progress||prompt||restart)}
  }
  function outcomeEvent(p,result){
    const index={start:p.install?0:4,success:p.install?1:5,failure:p.install?2:6,restart:3}[result]
    return p.notices[result]?events[index]:null
  }

  function codeError(){
    if(!draft()||method()==='copy')return ''
    const opts=draft().options,seen=new Set()
    for(const k of codeKeys){
      const codes=codeList(opts[k])
      if(!codes.length&&k===codeKeys[0])return 'Enter at least one success code.'
      if(opts[k].trim()&&!/^-?\d+(?:(?:\s*,\s*|\s+)-?\d+)*$/.test(opts[k].trim()))return 'Enter whole numbers separated by commas in '+k+'.'
      for(const code of codes){
        if(code<-2147483648||code>2147483647)return 'Enter a 32-bit integer in '+k+'.'
        if(code===0&&k!==codeKeys[0])return 'Keep 0 in Success codes. PSADT returns 0 after a successful installation.'
        if(code>=60000&&code<61000)return 'PSADT reserves codes 60000 to 60999 for errors. Remove '+code+'.'
        if(code===1618&&k!==codeKeys[3])return 'Move 1618 to Retry codes. PSADT uses it when a prompt times out.'
        if(code===1602&&['Install','Uninstall'].some(t=>plan(t).defer))return 'Code 1602 is reserved for postponements. Remove it from '+k+'.'
        if(seen.has(code))return 'Code '+code+' appears twice. Assign it to one outcome.'
        seen.add(code)
      }
    }
    if(!seen.has(0))return 'Include 0 in Success codes. PSADT returns 0 after a successful installation.'
    if(!seen.has(1618))return 'Include 1618 in Retry codes for installer conflicts and prompt timeouts.'
    if(!opts['Restart required'].trim()&&!opts['Restart initiated'].trim())return 'Enter at least one restart code for PSADT.'
    const time=opts['Timeout (minutes)'].trim()
    if(time&&(!/^\d+$/.test(time)||+time<1||+time>1440))return 'Enter 1 to 1440 minutes or leave the timeout blank.'
    return ''
  }

  function returnCodeRows(){
    const opts=method()==='copy'?codeDefaults:draft().options
    // PSADT normalises ordinary successful child results to zero.
    const rows=[[0,'Success'],...codeKeys.slice(1).flatMap((k,i)=>codeList(opts[k]).map(n=>[n,codeTypes[i+1]]))]
    if(['Install','Uninstall'].some(t=>plan(t).defer))rows.push([1602,'Retry'])
    for(const code of Object.values(codeDefaults).map(Number)){
      if(!rows.some(([n])=>n===code))rows.push([code,'Failed'])
    }
    return rows
  }

  return {remainingSeconds, timingIssue, processIssue, uxError, plan, outcomeEvent, codeError, returnCodeRows}
}

export { experienceRules }
