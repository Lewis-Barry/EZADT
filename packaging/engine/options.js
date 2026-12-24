const methods=['Installed app','Registry','File version','File or folder','Custom PowerShell','Registry value','MSI product code','MSI upgrade code']
const scopes=['System only','User only','Either']
const roots=['%LOCALAPPDATA%\\Programs','%LOCALAPPDATA%','%APPDATA%']
const userRoot=/%(?:localappdata|appdata|userprofile|homepath|onedrive(?:consumer|commercial)?)%/i
const versionedName=name=>'^'+name.replace(/[\\^$.|?*+()[\]{}]/g,'\\$&')+'(?:[\\s-]+v?\\d[\\w.+-]*)?(?:\\s*\\(.*\\))?$'
const extension=path=>path?.split('.').pop().toLowerCase()
const stageNames=['Before installation','After installation','Before uninstallation','After uninstallation']
const validKey=key=>/^HK(?:LM|CU):?\\[^\\\r\n]+(?:\\[^\\\r\n]+)*$/i.test(key)
const validFile=path=>validFolder(path)&&/\\[^\\]+$/.test(path)&&!/(^|\\)\.{1,2}($|\\)/.test(path)
function validFolder(path){return /^(?:[a-z]:\\|%[\w()]+%(?:\\|$)|\\\\[^\\]+\\[^\\]+)/i.test(path)&&!/[<>*?"|\r\n]/.test(path)}
const codeDefaults={'Success codes':'0','Restart required':'3010','Restart initiated':'1641','Retry codes':'1618'}
const codeTypes=['Success','Soft reboot','Hard reboot','Retry']
const codeKeys=Object.keys(codeDefaults)
const codeList=value=>value.trim()?value.trim().split(/[,\s]+/).map(Number):[]
function defaultOptions(){return {...codeDefaults,'Wait for child processes':'No','Timeout (minutes)':''}}
const removalMethods=['MSI product code','Installed app','Executable','PowerShell script','Custom command','Remove a file']
const validProductCode=s=>/^\{[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}\}$/i.test(s)
const toolkitVersion='4.1.8'
const restartOptions=['Managed by Intune','Managed by PSADT','No automatic restart']
const applyOptions=['Installation only','Uninstallation only','Both']
function applies(scope,type){return scope==='Both'||scope===applyOptions[type==='Install'?0:1]}
const detectionSettings=[['Rules format','Use a custom detection script'],['Run script as 32-bit process on 64-bit clients','No']]
const appFields={Name:'Enter the app name.',Publisher:'Enter the publisher.',Version:'Enter the app version.'}
function darkCompanyLogo(brand){
  return brand.on&&brand.style==='Fluent'&&brand.logo==='Upload company logo'&&brand.darkLogo==='Upload PNG'?brand.dark:''
}
function deploymentLogo(brand,dark=false){
  if(!brand.on)return ''
  if(brand.logo==='Upload company logo')return (dark&&darkCompanyLogo(brand))||brand.light
  return ''
}
function brandingIssue(brand){
  if(!brand.on)return ''
  if(brand.logo==='Upload company logo'){
    if(!brand.light)return 'Choose a PNG for the company logo.'
    if(brand.style==='Fluent'&&brand.darkLogo==='Upload PNG'&&!brand.dark)return 'Choose a dark logo or use the company logo in both modes.'
  }
  return ''
}
const numericVersion=value=>/^\d+(?:\.\d+){1,3}$/.test(value)&&value.split('.').every(n=>Number(n)<=2147483647)
function versionGreater(left,right){
  const a=left.split('.').map(Number),b=right.split('.').map(Number)
  for(let i=0;i<4;i++)if((a[i]||0)!==(b[i]||0))return (a[i]||0)>(b[i]||0)
  return false
}
function defaultRemoval(method,primary){
  if(method==='exe')return {choice:2,files:{2:primary},args:{}}
  return {choice:method==='msi'?0:method==='copy'?5:4,files:{},args:{}}
}

const installers={msi:'Windows Installer',msp:'Apply an MSI patch',exe:'Run a program',ps1:'Run a PowerShell script',cmd:'Run a batch file',copy:'Copy a file',custom:'Custom command'}
function defaultMethod(path){
  const ext=extension(path)
  if(ext==='bat')return 'cmd'
  return ['msi','msp','exe','ps1','cmd'].includes(ext)?ext:'copy'
}
function newDraft(file){
  return {
    ps:extension(file)==='ps1'?{architecture:'64-bit',policy:'Inherit'}:null,
    product:'',removals:{},patch:null,patchedVersion:'',options:defaultOptions(),
    stages:stageNames.map(()=>({items:[],editing:null})),
    method:defaultMethod(file),args:{},transform:null,
    destination:'',custom:'{file}',uninstall:{},removeArgs:''
  }
}
const actionKinds=['command', 'terminate', 'copy', 'delete', 'folder', 'shortcut', 'set', 'unset']

export {
  validFolder, defaultOptions, applies, darkCompanyLogo, deploymentLogo, brandingIssue,
  versionGreater, defaultRemoval, defaultMethod, newDraft, methods, scopes, roots, userRoot,
  versionedName, extension, stageNames, validKey, validFile, codeDefaults, codeTypes, codeKeys,
  codeList, removalMethods, validProductCode, toolkitVersion, restartOptions, applyOptions,
  detectionSettings, appFields, numericVersion, installers, actionKinds
}
