import { methods, scopes, applyOptions } from './options.js'

const initialValues={Name:'',Description:'',Publisher:'',Version:'',Architecture:'x64','Install behaviour':'System','Display name':'','Version comparison':'This version or newer','Installation arguments':'','Uninstallation arguments':'','Restart behaviour':'Managed by Intune'}
Object.assign(initialValues,{
  'Detection method':methods[0],'Name match':'Name with version','Installation scope':scopes[0],
  'Folder name':'',Executable:'','File path':'','File or folder path':'',
  'Custom script':'','Check file version':'Yes'
})
Object.assign(initialValues,{'Registry key':'','Value name':'','Expected data':'','Product code':''})

const defaultEvents=[
 ['Installation started','Windows is installing {AppName} {AppVersion}.','Information'],
 ['Installation complete','{AppName} is ready to use.','Information'],
 ['Installation failed','Windows couldn’t install {AppName}. Contact IT support.','Error'],
 ['Restart required','Restart your device to finish applying changes to {AppName}.','Warning'],
 ['Uninstallation started','Windows is removing {AppName}.','Information'],
 ['Uninstallation complete','Windows removed {AppName}.','Information'],
 ['Uninstallation failed','Windows couldn’t remove {AppName}. Contact IT support.','Error']
].map(([label,message,icon],i)=>({label,message,icon,title:'{AppName}',on:i<3}))
const defaultUX={
 notices:{label:'Windows notifications',on:false},
 progress:{label:'Installation progress',on:false,scope:applyOptions[0],message:'Installing {AppName} {AppVersion}. Please wait.',remove:'Removing {AppName}. Please wait.',version:true,top:false},
 close:{label:'Close applications',on:false,scope:applyOptions[0],apps:[{primary:true}],prompt:true,message:'',messageEdited:false,seconds:300,defer:false,times:3,interval:5,deferScope:'Both',block:false},
 restart:{label:'Restart behaviour',message:'Save your work and restart your device.',seconds:3600},
 brand:{label:'Dialog branding',on:false,style:'Fluent',org:'',accent:'#0078d4',useDefault:true,logo:'PSADT default',darkLogo:'Use company logo',light:'',dark:'',banner:''}
}
function closeMessage(d){
  if(d.apps.length!==1)return 'Save your work and close the applications listed below to continue.'
  const app=d.apps[0]
  return 'Save your work and close '+(app.description.trim()||app.name.trim()||'the app')+' to continue.'
}
function setCloseDefaults(values,d){
  const primary=d.apps.find(a=>a.primary)
  if(primary){
    if(!primary.nameEdited)primary.name=''
    if(!primary.descriptionEdited)primary.description=values.Name.trim()
  }
  if(!d.messageEdited)d.message=closeMessage(d)
}
setCloseDefaults(initialValues,defaultUX.close)

export { closeMessage, setCloseDefaults, initialValues, defaultEvents, defaultUX }
