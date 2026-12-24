import { outputName } from '../core.js'
import { actionRules } from './actions.js'
import { changeRules } from './changes.js'
import { detectionRules } from './detection.js'
import { experienceRules } from './experience.js'
import { identity } from './identity.js'
import { installationRules } from './installers/install.js'
import { windowsInstaller } from './installers/msi.js'
import { removalRules } from './installers/removal.js'
import {
  userRoot, restartOptions, detectionSettings, appFields, brandingIssue, defaultOptions, codeList,
  codeKeys, deploymentLogo, darkCompanyLogo, toolkitVersion
} from './options.js'

function deploymentRules(input){
  const {values, files, active, ux}=input

  // All selectors read the same input, either a live project or a captured build.
  const app=identity(input)
  const msi=windowsInstaller(input, app)
  const install=installationRules(input, app, msi)
  const uninstall=removalRules(input, app, install)
  const actions=actionRules(input, app)
  const detection=detectionRules(input, app, msi, install, actions)
  const experience=experienceRules(input, app, install, uninstall)
  const changes=changeRules(input, app, msi, uninstall, detection)

  const {
    draft, method, removal, systemInstall, patched, meta, familyRule, removeName, removeVendor,
    removeKey, nsisApp, productCode
  }=app
  const {familyLines, transformIndex, msiUpdate}=msi
  const {installError, powerShellLaunch, installCommand, processTarget, copiedPath}=install
  const {powerShellRemoval, removalError, removeCommand}=uninstall
  const {deploymentStages, stageError}=actions
  const {detectionError, detectionSummaryText}=detection
  const {uxError, plan, outcomeEvent, codeError, returnCodeRows}=experience
  const {packageName}=changes

  function profileIssue(){
    if(!systemInstall())return ''
    const d=draft(),r=removal()
    if(method()==='copy'&&userRoot.test(d.destination))return 'The destination is in a user profile. Choose User in Package information or select a device folder.'
    if(r.choice===5&&userRoot.test(r.path??copiedPath()))return 'The removal path is in a user profile. Choose User or select a device file.'
    return ''
  }
  function intuneAppFields(){
    const name=values.Name.trim()
    return [['Name',name],['Description',values.Description.trim()||name],['Publisher',values.Publisher.trim()],['App version',values.Version.trim()]]
  }
  function programFields(){
    const time=method()==='copy'?'':draft()?.options['Timeout (minutes)'].trim()
    return [
      ['Installer type','Command line'],
      ['Install command',plan('Install').command,'install'],
      ['Uninstaller type','Command line'],
      ['Uninstall command',plan('Uninstall').command,'uninstall'],
      ['Installation time required (mins)',time||'60'],
      ['Allow available uninstall','Yes'],
      ['Install behavior',values['Install behaviour']],
      ['Device restart behavior',plan('Install').manager===restartOptions[0]?'Determine behavior based on return codes':'No specific action']
    ]
  }

  function intuneSettings(){
    return [...intuneAppFields(),...programFields(),...detectionSettings]
  }

  function downloadIssues(){
    const issues=[]
    const add=(step,reason)=>{if(reason)issues.push({step,reason})}
    if(active.length){
      if(input.metadataPending)add(1,'Wait for the file details to load.')
      for(const [key,message] of Object.entries(appFields))if(!values[key].trim())add(1,message)
      try{outputName(packageName())}catch(e){add(1,e.message)}
    }
    if(!active.length)add(0,'Add files to start a package.')
    else if(!draft())add(2,'Choose a target file.')
    else{
      add(2,installError()||codeError()||stageError())
      if(profileIssue())add(method()==='copy'&&userRoot.test(draft().destination)?2:3,profileIssue())
      add(3,removalError()||stageError(2))
      add(4,detectionError())
      add(5,uxError())
      add(5,brandingIssue(ux.brand))
      if(ux.brand.on&&/[$`]/.test(ux.brand.org))add(5,'Remove dollar signs and backticks from the organisation name.')
      if(ux.close.on&&ux.close.block&&values['Install behaviour']==='User')add(5,'Turn off Block reopening or choose System in Package information.')
    }
    return issues
  }

  function scriptName(){
    return 'Detect-'+packageName().replace(/[\\/:*?"<>|\x00-\x1F]/g,'_')+'.ps1'
  }

  function deploymentOptions(){
    const d=draft(), r=removal(), kind=method(), o=kind==='copy'?defaultOptions():d.options
    const tokens={AppName:values.Name,AppVersion:values.Version,Publisher:values.Publisher}
    const message=text=>text.replace(/\{(AppName|AppVersion|Publisher)\}/g,(_,k)=>tokens[k])
    const plans=['Install','Uninstall'].map(type=>{
      const p=plan(type)
      p.events={}
      for(const key of ['start','success','failure','restart']){
        const event=outcomeEvent(p,key)
        if(event)p.events[key]={title:message(event.title),message:message(event.message),icon:event.icon}
      }
      return p
    })
    const {progress,close,restart,brand}=ux
    return {
      name:values.Name.trim(),publisher:values.Publisher.trim(),version:values.Version.trim(),
      system:values['Install behaviour']==='System',arch:values.Architecture==='Architecture independent'?'':values.Architecture,
      target:files[input.primary],method:kind,args:d.args[kind],ps:kind==='ps1'?powerShellLaunch():null,
      transform:files[transformIndex()],patch:patched()?(kind==='msp'?files[input.primary]:files[d.patch]):null,
      update:msiUpdate(),
      patchProduct:patched()?productCode():null,patchedVersion:patched()?d.patchedVersion:null,
      command:kind==='cmd'?('"'+files[input.primary]+'" '+(d.args.cmd||'')).trim():installCommand(),
      destination:d.destination.trim(),wait:processTarget()&&o['Wait for child processes']==='Yes',
      success:codeList(o[codeKeys[0]]),softReboot:codeList(o[codeKeys[1]]),reboot:codeList(o[codeKeys[1]]).concat(codeList(o[codeKeys[2]])),
      stages:deploymentStages().map(items=>items.map(a=>({...a,file:files[a.source]}))),
      removal:{choice:r.choice,product:productCode(),target:files[input.primary],file:files[r.files[r.choice]],
        family:r.choice===0&&familyRule()?familyLines():null,ps:powerShellRemoval(),
        scope:values['Install behaviour'],
        blocked:r.choice===1&&plans[1].close&&close.block?close.apps.map(a=>a.name.trim()+'.exe'):[],
        args:r.choice===0?d.removeArgs:r.args[r.choice]||'',command:removeCommand(),
        name:removeName(),vendor:removeVendor(),key:removeKey(),nsis:nsisApp(),path:r.path??copiedPath()},
      plans,brand:{...brand,appIcon:deploymentLogo(brand),darkIcon:darkCompanyLogo(brand)},
      close:{...close,message:close.messageEdited?message(close.message):close.message},
      restart:{...restart,message:message(restart.message)},
      progress:{...progress,title:values.Name+(progress.version?' '+values.Version:''),
        message:message(progress.message),remove:message(progress.remove)}
    }
  }

  function settingsText(sha256){
    const codes=returnCodeRows()
    const fields=[
      ...intuneSettings(),['Detection script',scriptName()],['App architecture',values.Architecture],
      ['PSAppDeployToolkit',toolkitVersion],['Package',packageName()+'.intunewin'],
      ['Package SHA-256',sha256],['Detection',detectionSummaryText()],
      ['Installation',installCommand().replaceAll('\n',' | ')],['Removal',removeCommand().replaceAll('\n',' | ')],
      ['Installer success codes',method()==='copy'?'0':draft().options['Success codes']],
      ['MSI product code',meta().ProductCode],['MSI upgrade code',meta().UpgradeCode]
    ]
    return [
      'Intune settings','',
      ...fields.filter(([,value])=>value).map(([label,value])=>label+'\t'+value),
      '','Return codes',...codes.map(([code,result])=>code+'\t'+result),''
    ].join('\r\n')
  }

  return {
    ...app, ...msi, ...install, ...uninstall, ...actions, ...detection, ...experience, ...changes,
    intuneAppFields, programFields, intuneSettings, downloadIssues, scriptName, deploymentOptions, settingsText
  }
}

export { deploymentRules }
