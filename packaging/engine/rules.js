// Shared between the standalone page and the headless tests. These functions only
// read the supplied project. UI commands and background work live outside this file.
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
// Mirrors InstallParams, UninstallParams and SilentParams in the bundled config.
const msiDefaults=' REBOOT=ReallySuppress /QN'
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
// An unclosed bracket or quote in an action stops the whole deployment script from loading.
// shortcut: checks brackets, quotes and continued lines only, use a PowerShell parser if other syntax errors matter.
function scriptIssue(source){
  const text=source.trim(),open=[]
  const comment=/<#[\s\S]*?#>|(?<![^\s;(){}|&,])#[^\r\n]*/y
  const literal=/@['\u2018-\u201b][ \t]*\r?\n(?:[\s\S]*?\n)?['\u2018-\u201b]@|@["\u201c-\u201e][ \t]*\r?\n(?:[\s\S]*?\n)?["\u201c-\u201e]@|['\u2018-\u201b](?:[^'\u2018-\u201b]|['\u2018-\u201b]{2})*['\u2018-\u201b]|\$\{[^}]*\}|`[\s\S]|(?<=\s)--%[^\r\n]*/y
  const quoted=/(?:[^"\u201c-\u201e`$]|`[\s\S]|["\u201c-\u201e]{2}|\$(?!\())*/y
  let i=0,last=''
  const skip=pattern=>{
    pattern.lastIndex=i
    const found=pattern.test(text)
    if(found)i=pattern.lastIndex
    return found
  }
  while(i<text.length){
    if(open.at(-1)==='"'){
      skip(quoted)
      if(text.startsWith('$(',i)){open.push(')');i+=2}
      else if(i<text.length&&text[i]!=='`'){open.pop();i++}
      else break
      continue
    }
    if(skip(comment))continue
    if(skip(literal)){last='';continue}
    const c=text[i]
    if(/['\u2018-\u201b]/.test(c)||text.startsWith('<#',i)||/[)}]/.test(c)&&open.pop()!==c)return scriptError
    if(/["\u201c-\u201e]/.test(c))open.push('"')
    else if(c==='(')open.push(')')
    else if(c==='{')open.push('}')
    if(c.trim())last=c
    i++
  }
  return open.length||/[`|,]/.test(last)?scriptError:''
}
const scriptError='Finish the command. A bracket, quotation mark or line is incomplete.'
function msiSwitchError(args){
  // Preserve PSADT defaults by accepting properties only. Quoted values may contain spaces.
  if(!/^(?:\s*[a-z_][\w.]*=(?:"(?:[^"]|"")*"|[^\s"]+)(?=\s|$))*\s*$/i.test(args||'')||
    /(?:^|\s)(?:REBOOT|REBOOTPROMPT|PATCH|TRANSFORMS|TRANSFORMSSECURE|UILEVEL)=/i.test(args||''))
    return 'Enter MSI properties such as ALLUSERS=1. EZADT supplies the silent and restart options.'
  return ''
}

function defaultRemoval(method,primary){
  if(method==='exe')return {choice:2,files:{2:primary},args:{}}
  return {choice:method==='msi'?0:method==='copy'?5:4,files:{},args:{}}
}

// Save the editable settings before token expansion. File indices are local to
// one session, so persist paths for every reference, including nested actions.
function mapProjectFiles(d,map){
  d.transform=map(d.transform)
  d.patch=map(d.patch)
  for(const stage of d.stages)for(const a of stage.items)if(a.kind==='copy')a.source=map(a.source)
  for(const r of Object.values(d.removals)){
    for(const k of Object.keys(r.files))r.files[k]=map(r.files[k])
    delete r.previousExecutable
  }
}

function serializeProject(input,format){
  const {files,primary,active,values,editedAppFields,customPackageName,selectedRoots,extraPaths,ux,events}=input
  const d=structuredClone(input.draft)
  if(d.ps)delete d.ps.open
  for(const k of ['expanded','hashing','hashError','digest'])delete d[k]
  for(const stage of d.stages)for(const a of stage.items)if(a.kind!=='copy')delete a.source
  mapProjectFiles(d,i=>active.includes(i)?files[i]:null)
  return {schema:format,target:files[primary],draft:d,values,edited:[...editedAppFields],
    customPackageName,roots:[...selectedRoots],extraPaths,ux,events}
}

function deploymentRules(input) {
  const {values, files, active, sourceFiles, selectedRoots, ux, events} = input
  const draft = () => input.draft
  const method = () => draft()?.method
  const removal = () => draft() ? draft().removals[method()] ?? defaultRemoval(method(),input.primary) : null
  const titles = ['Source files','Package information','Installation','Uninstallation','Detection','User experience']

  // Shared decisions for the editor, review, download and PSADT generator.
  const systemInstall=()=>values['Install behaviour']==='System'
  const patched=()=>method()==='msp'||(method()==='msi'&&draft().patch!=null)
  const meta=()=>draft()?.metadata||{}
  const familyRule=()=>method()==='msi'&&!patched()&&values['Detection method']===methods[7]
  // MSI detection uses the installed identity even when the Intune label differs.
  // Other targets default to the editable package version and publisher.
  const installedMetadata=()=>extension(files[input.primary])==='msi'?meta():{}
  const detectionVersion=()=>patched()?draft().patchedVersion:(values['Detection version']??installedMetadata().Version??values.Version).trim()
  const installedName=()=>values['Display name'].trim()
  const installedPublisher=()=>(values['Installed publisher']??installedMetadata().Publisher??values.Publisher).trim()
  const editionText=()=>(values['Edition text']||'').trim()
  const removeName=()=>(removal().name??(installedName()||values.Name)).trim()
  const removeVendor=()=>(removal().vendor??installedPublisher()).trim()
  // The key name under Uninstall. It identifies an app more reliably than its name and publisher.
  const removeKey=()=>(removal().key||'').trim()
  // The file shows its installer type. WinGet names it when the installer is wrapped in another archive.
  const nsisApp=()=>meta().Installer==='nullsoft'||!!removal().nsis
  const productCode=()=>(draft()?.product||meta().ProductCode||'').trim()
  const comparisonVersion=()=>padVersion(detectionVersion())

  function identityDefault(){
    if(method()==='msi'&&validProductCode(meta().ProductCode||'')){
      return methods[6]
    }
    return methods[0]
  }

  function patchError(){
    if(!patched())return ''
    if(meta().ProductCode&&productCode().toLowerCase()!==meta().ProductCode.toLowerCase()&&draft().transform==null)
      return 'The product code differs from the base MSI. Use its product code or select the matching transform.'
    if(!validProductCode(productCode()))return 'Enter the product code of the MSI to patch.'
    const target=draft().patchedVersion
    if(!numericVersion(target))return 'Enter the installed version after patching, such as 2.1.3.'
    const base=meta().Version||values.Version
    if(method()==='msi'&&(!numericVersion(base)||!versionGreater(target,base)))
      return 'Enter a patched version higher than the base MSI version. For patches that keep the same version, use a custom command and detection script.'
    return ''
  }

  function dependencyIssue(){
    if(method()!=='msi')return ''
    for(const [key,label] of [['transform','transform'],['patch','patch']]){
      const i=draft()[key]
      if(i==null)continue
      if(!active.includes(i)||!sourceFiles[i]?.size)return 'The '+label+' file '+files[i]+' is missing or empty. Select a replacement or choose None.'
    }
    return ''
  }

  // Resolve related MSI products in the chosen account and registry view. Return
  // only product codes matching the publisher and version for both operations.
  function familyLines(){
    const m=meta(),q=psLiteral,op=values['Version comparison']==='Exact version'?'-eq':'-ge'
    const roots=uninstallKeys(systemInstall()?'HKLM':'HKCU',m.Architecture)
    const edition=editionText()?' -and $entry.DisplayName -match [regex]::Escape('+q(editionText())+')':''
    return [
      "$wi = New-Object -ComObject WindowsInstaller.Installer -ErrorAction Stop",
      '$codes = @('+q(m.ProductCode)+')',
      // Enumerate the collection. Its Count reads as null after the first access.
      '$codes += $wi.RelatedProducts('+q(m.UpgradeCode)+')',
      '$matchedProducts = @(foreach ($code in ($codes | Sort-Object -Unique)) {',
      '    foreach ($root in @('+roots.join(', ')+')) {',
      '        $entry = Get-ItemProperty -LiteralPath ($root + $code) -ErrorAction SilentlyContinue',
      '        if ($entry -and $entry.Publisher -eq '+q(installedPublisher())+edition+' -and '+readVersion('$entry.DisplayVersion')+' '+op+' [version]'+q(comparisonVersion())+') {',
      '            $code',
      '            break',
      '        }',
      '    }',
      '})'
    ]
  }
  const bothViews=(hive,arch)=>hive==='HKCU'||!['x86','x64','ARM64'].includes(arch)
  function uninstallKeys(hive,arch){
    const native=hive+':\\Software\\',tail='Microsoft\\Windows\\CurrentVersion\\Uninstall\\'
    const locations=bothViews(hive,arch)?['','WOW6432Node\\']:arch==='x86'?['WOW6432Node\\']:['']
    const keys=locations.map(w=>psLiteral(native+w+tail))
    if(arch==='x86'&&hive==='HKLM')return ["$(if ([Environment]::Is64BitOperatingSystem) { "+keys[0]+" } else { "+psLiteral(native+tail)+" })"]
    return keys
  }

  // Intune limits the length of a detection script, so these use aliases, inline
  // values and no optional spaces. The wrapper script keeps the readable forms.
  const systemAccount='[Security.Principal.WindowsIdentity]::GetCurrent().IsSystem'
  const systemGuard='if('+systemAccount+'){exit 1}'
  const detected="{'Detected';exit}"
  const uninstallPath=(root,name)=>'"'+root+'Microsoft\\Windows\\CurrentVersion\\Uninstall\\'+name+'"'
  // Read entries from both registry views. The name is * or a validated product code.
  const uninstallEntries=(hive,name)=>"'','WOW6432Node\\'|%{gp "+uninstallPath(hive+':\\Software\\${_}',name)+' -EA 0}'
  // Same rule as familyLines: one related product matching the publisher and version.
  function msiDetection(){
    const m=meta(),q=psLiteral,hive=systemInstall()?'HKLM':'HKCU',both=bothViews(hive,m.Architecture)
    // The outer filter keeps a product when a view passes, so each view name must be a non-empty string.
    const root=hive+':\\Software'+(both?'${_}':m.Architecture==='x86'?"\\$('WOW6432Node\\'*[Environment]::Is64BitOperatingSystem)":'\\')
    const entry='($e=gp -L '+uninstallPath(root,'$p')+' -EA 0)-and$e.Publisher -eq'+q(installedPublisher())+
      (editionText()?'-and$e.DisplayName -match[regex]::Escape('+q(editionText())+')':'')+
      '-and'+readVersion('$e.DisplayVersion')+(values['Version comparison']==='Exact version'?'-eq':'-ge')+q(comparisonVersion())
    return [...(systemInstall()?[]:[systemGuard]),
      '$w=New-Object -com WindowsInstaller.Installer -EA 1',
      '$c=,'+q(m.ProductCode),
      '$c+=$w.RelatedProducts('+q(m.UpgradeCode)+')',
      'if(@($c|sort -u|?{$p=$_;'+(both?"'\\','\\WOW6432Node\\'|?{"+entry+'}':entry)+'}).Count -eq 1)'+detected,
      'exit 1'].join('\n')
  }

  function automaticScope(){
    const scope=values['Installation scope']
    return systemInstall()&&scope===scopes[2]?scopes[0]:scope
  }
  function profileIssue(){
    if(!systemInstall())return ''
    const d=draft(),r=removal()
    if(method()==='copy'&&userRoot.test(d.destination))return 'The destination is in a user profile. Choose User in Package information or select a device folder.'
    if(r.choice===5&&userRoot.test(r.path??copiedPath()))return 'The removal path is in a user profile. Choose User or select a device file.'
    return ''
  }
  function actionProfileIssue(a){
    return systemInstall()&&a.kind!=='command'&&[a.path,a.destination,a.target,a.key].some(v=>v&&(userRoot.test(v)||/^HKCU/i.test(v)))
  }
  function registryView(){
    return values['Registry view']??(method()==='ps1'&&draft().ps.architecture==='32-bit'?'32-bit':'Native')
  }
  function powerShellRemoval(){
    const r=removal(),ps=draft().ps
    return {architecture:r.architecture??ps?.architecture??'64-bit',policy:r.policy??ps?.policy??'Inherit'}
  }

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

  function detectedMarker(){
    if(!draft()||patched())return
    const key=s=>s.replace(':\\','\\').toLowerCase()
    return draft().stages[1].items.findLast(a=>
      (values['Detection method']===methods[5]&&a.kind==='set'&&key(a.key)===key(values['Registry key'].trim())&&
        a.name.toLowerCase()===values['Value name'].toLowerCase()&&registryView()==='Native')||
      (values['Detection method']===methods[3]&&a.kind==='shortcut'&&key(a.path)===key(values['File or folder path'])))
  }
  function needsCleanup(marker){
    return !draft().stages[3].items.some(a=>marker.kind==='set'?
      a.kind==='unset'&&a.key===marker.key&&a.name===marker.name:a.kind==='delete'&&a.path===marker.path)
  }
  // A package-owned marker must not mask an app that was removed separately.
  function markerOwner(){
    if(!detectedMarker())return
    const hive=systemInstall()?'HKLM':'HKCU',r=removal()
    const code=method()==='msi'||r.choice===0?productCode():''
    const registration=r.choice===1
    if(!registration&&!validProductCode(code))return
    const key=registration&&removeKey()
    const match=key?'|?{$_.PSChildName -eq'+psLiteral(key)+'}':registration?'|?{$_.DisplayName -eq'+psLiteral(removeName())+'-and$_.Publisher -eq'+psLiteral(removeVendor())+'}':''
    return {
      label:key||(registration?removeName()+' by '+removeVendor():code),
      script:'if(@('+uninstallEntries(hive,registration?'*':code)+match+').Count -ne 1){exit 1}\n'
    }
  }
  function markerError(){
    if(draft()?.markerChanged)return 'The post-install action changed. Choose the suggested rule again or edit detection.'
    const a=detectedMarker()
    if(!a)return ''
    if(!draft().linkedRule&&needsCleanup(a))return 'The detection marker will remain after removal. Add a cleanup action in Uninstallation or use the suggested rule.'
    if(a.kind==='set'&&values['Expected data']!==''&&values['Expected data']!==(a.type==='DWord'?String(Number(a.data)):a.data))
      return 'The expected value differs from the post-install action. Use the suggested rule.'
    return ''
  }
  function markerCleanup(){
    const a=detectedMarker()
    if(!a||!draft().linkedRule||!needsCleanup(a))return
    return a.kind==='set'?{kind:'unset',key:a.key,name:a.name}:{kind:'delete',path:a.path}
  }
  function deploymentStages(){
    const stages=draft().stages.map(s=>s.items.slice())
    const cleanup=markerCleanup()
    if(cleanup)stages[3].push(cleanup)
    return stages
  }

  // A replacement can reuse the index and filename while an older hash is pending.
  function isCopiedFileRule(){
    return method()==='copy'&&values['Detection method']===methods[3]&&!!copiedPath()&&
      values['File or folder path'].toLowerCase()===copiedPath().toLowerCase()
  }
  function verifyCopy(){
    return isCopiedFileRule()&&values['File check']!=='File exists'
  }

  function defaultPackageName(){
    if(!values.Name.trim())return ''
    return (values.Name+' '+values.Version).trim().replace(/\s+/g,'_')+(values.Architecture==='Architecture independent'?'':'_'+values.Architecture)
  }
  function packageName(){return input.customPackageName||defaultPackageName()}

  function detectionSuggestion(){
    const d=draft()
    if(!d||patched())return
    const path=path=>({label:path,fields:{'Detection method':methods[3],'File or folder path':path}})
    if(method()==='copy'&&!installError())return path(copiedPath())
    for(const a of d.stages[1].items.slice().reverse()){
      if(a.kind==='set')return {label:a.key+'\\'+a.name,fields:{'Detection method':methods[5],'Registry key':a.key,'Value name':a.name,'Expected data':a.type==='DWord'?String(Number(a.data)):a.data,'Registry view':'Native'}}
      if(a.kind==='shortcut')return path(a.path)
    }
    if(method()==='msi'&&!familyRule()&&validProductCode(productCode()))return {label:'MSI product code',fields:{'Detection method':methods[6],'Product code':productCode()}}
  }

  function registryValuePath(){
    return values['Registry key'].trim().replace(/^(HKLM|HKCU):?/i,'$1:')
  }
  function extraDetection(method){
    const q=psLiteral
    if(method===methods[5]){
      const path=registryValuePath(),expected=values['Expected data'],profile=/^HKCU/i.test(path)
      const name=q(values['Value name'])
      // The registry returns a DWORD as a signed integer, as the wrapper writes it.
      const test=!expected?'$null -ne$v':detectedMarker()?.type==='DWord'?'$v -is[int]-and$v -eq '+(Number(expected)|0):'"$v"-ceq'+q(expected)
      const read=registryView()==='32-bit'
        ?['$k=[Microsoft.Win32.RegistryKey]::OpenBaseKey('+q(profile?'CurrentUser':'LocalMachine')+",'Registry32').OpenSubKey("+q(path.slice(6))+')','if($k){$v=$k.GetValue('+name+')}']
        :['$v=[Microsoft.Win32.Registry]::GetValue('+q((profile?'HKEY_CURRENT_USER':'HKEY_LOCAL_MACHINE')+path.slice(5))+','+name+',$null)']
      return [...(profile?[systemGuard]:[]),...read,'if('+test+')'+detected,'exit 1'].join('\n')
    }
    const user=values['Install behaviour']==='User'
    const op=!patched()&&values['Version comparison']==='Exact version'?'-eq':'-ge'
    return (user?systemGuard+'\n':'')+'if('+uninstallEntries(user?'HKCU':'HKLM',patched()?productCode():values['Product code'].trim())+
      '|?{'+readVersion('$_.DisplayVersion')+op+q(comparisonVersion())+'})'+detected+'\nexit 1'
  }

  function detectionOptions(){
    const method=patched()?methods[6]:values['Detection method'],scope=automaticScope()
    const auto=method===methods[0],registry=auto||method===methods[1]
    const user=scope!==scopes[0],system=scope!==scopes[1]
    const bases=auto?[...(user&&values.Executable.trim()?selectedRoots:[]),...input.extraPaths.filter(p=>user||!userRoot.test(p))]:[]
    const flexible=auto&&removal()?.choice!==1
    const contains=flexible&&values['Name match']==='Contains'
    const versioned=flexible&&values['Name match']==='Name with version'
    // Installed app removal by key identifies the app the same way here.
    const key=registry&&removal()?.choice===1&&removeKey()
    const anyVersion=auto&&values['Version comparison']==='Any version'
    return {method,scope,auto,registry,user,system,bases,flexible,contains,versioned,key,anyVersion}
  }

  function detectionError(){
    const {method,registry,user,bases,flexible,key,anyVersion}=detectionOptions()
    if(patched())return patchError()
    if(markerError())return markerError()
    if(method===methods[4]){
      const script=values['Custom script'].replace(/#.*$/gm,'').trim()
      if(!script)return 'Paste a PowerShell detection script.'
      if(/^(?:exit\s+0|return)\s*;?$/i.test(script))return 'This script writes no output. Write a message and exit with code 0 when the app is present.'
      return ''
    }
    if(method===methods[0]&&systemInstall()&&input.extraPaths.some(path=>userRoot.test(path)))
      return 'A custom path uses a user profile. Remove the path or choose User in Package information.'
    if(registry&&systemInstall()&&values['Installation scope']===scopes[1])return 'System cannot check a user-only rule. Select System only or change Install behaviour to User.'
    if(method===methods[7]&&(!meta().UpgradeCode||!meta().ProductCode||!installedPublisher()))return 'Select an MSI with an upgrade code and publisher or choose another detection method.'
    if(draft()?.method==='copy'&&registry)return 'A file copy creates no Installed apps entry. Use the copied file or choose another detection rule.'
    if(method===methods[7]&&removal()?.choice===1)return 'Installed app removal matches an exact name. Choose MSI removal or Registry detection.'
    // An uninstall key replaces the name and publisher.
    if(registry&&!key&&draft()?.method==='exe'&&/^(setup|installer|install)$/i.test(installedName()))
      return 'Enter the installed app name from Windows Settings or choose a file rule.'
    if(registry&&removal()?.choice===1){
      if(!removeKey()&&(removeName().toLowerCase()!==installedName().toLowerCase()||removeVendor().toLowerCase()!==installedPublisher().toLowerCase()))
        return 'The name or publisher differs from Uninstallation. Match both fields.'
      if(values['Installation scope']!==scopes[systemInstall()?0:1])return 'Match the detection scope to the install account for Installed app removal.'
    }
    if(method===methods[5]){
      if(!validKey(values['Registry key'].trim()))return 'Enter a registry key such as HKLM\\Software\\Contoso.'
      if(!values['Value name'].trim())return 'Enter a registry value name.'
      if(/^HKCU/i.test(registryValuePath())&&values['Install behaviour']==='System')return 'Choose User in Package information to check HKCU.'
      return ''
    }
    if(method===methods[6]&&productCode()&&values['Product code'].trim().toLowerCase()!==productCode().toLowerCase())return 'The product code differs from the selected MSI. Use its product code or change the removal settings.'
    if(method===methods[6]&&!validProductCode(values['Product code'].trim()))return 'Enter the MSI product code in braces.'
    if(registry&&!key&&!flexible&&!installedPublisher())return 'Enter the publisher shown in Installed apps.'
    if(registry&&!key&&!values['Display name'].trim())return 'Enter the app name shown in Windows Settings.'
    if(!anyVersion&&method!==methods[3]&&!numericVersion(comparisonVersion())){
      const parts=detectionVersion().split('.')
      if(parts.some(part=>/^\d+$/.test(part)&&Number(part)>2147483647))return 'Use 2147483647 or less for each part of the version.'
      return 'Enter a version such as 2, 2.1 or 2.1.3.4.'
    }
    if(method===methods[6]||method===methods[7])return ''
    if(bases.length){
      if(!/^[^\\/:*?"<>|]+\.exe$/i.test(values.Executable))return 'Enter an executable filename such as Reader.exe.'
      if(/[:*?"<>|]|^[/\\]|(?:^|[/\\])\.\.(?:[/\\]|$)/.test(values['Folder name']))return 'Enter a folder relative to each search location.'
    }
    const paths=registry?bases:[values[method===methods[2]?'File path':'File or folder path']]
    for(const path of paths){
      if(!/^(?:[a-z]:\\|%[a-z0-9_()]+%(?:\\|$))/i.test(path)||/[<>*?"|\r\n]/.test(path))return 'Enter a full Windows path or remove the empty location.'
      if(!registry&&userRoot.test(path)&&values['Install behaviour']==='System')return 'Choose User in Package information to check a profile folder.'
      if(registry&&!user&&userRoot.test(path))return 'Select User only or Either to check a profile folder.'
    }
    if(verifyCopy()&&!draft().digest)return draft().hashError||'Wait for the file checksum.'
    return ''
  }
  function scriptText(){
    if(detectionError())return ''
    return (markerOwner()?.script||'')+detectionBody()
  }
  // The name alone, or followed by a version and text in brackets: 7-Zip, 7-Zip 26.03 (x64), Notepad++ (64-bit x64).
  // Other words after the name fail, so 7-Zip ZS stays separate.

  function detectionBody(){
    const {method,registry,user,system,bases,contains,versioned,key,anyVersion}=detectionOptions()
    if(method===methods[4])return values['Custom script']
    if(method===methods[7])return msiDetection()
    if(method===methods[5]||method===methods[6])return extraDetection(method)
    const q=psLiteral,lines=[]
    const version=(values['Version comparison']==='Exact version'?'-eq':'-ge')+q(comparisonVersion())
    if(registry){
      const publisher=installedPublisher()
      const match=key?'$_.PSChildName -eq'+q(key):
        (contains?'"$($_.DisplayName)".IndexOf('+q(installedName())+',[StringComparison]::OrdinalIgnoreCase)-ge 0':
          versioned?'$_.DisplayName -match'+q(versionedName(installedName())):'$_.DisplayName -eq'+q(installedName()))+
        (publisher?'-and$_.Publisher -eq'+q(publisher):'')
      const newer=anyVersion?'':readVersion('$_.DisplayVersion')+version
      let entries=uninstallEntries(system?'HKLM':'HKCU','*')
      if(system&&user){
        lines.push("$h=,'HKLM'",'if(!'+systemAccount+"){$h+='HKCU'}")
        entries='$h|%{$r=$_;'+uninstallEntries('${r}','*')+'}'
      }else if(user)lines.push(systemGuard)
      // Installed app removal needs one match by name and publisher before the version check.
      if(removal()?.choice===1)lines.push('$a=@('+entries+'|?{'+match+'})','if($a.Count -ne 1){exit 1}','if($a'+(newer&&'|?{'+newer+'}')+')'+detected)
      else lines.push('if('+entries+'|?{'+match+(newer&&'-and'+newer)+'})'+detected)
    }
    const paths=registry?bases.map(base=>[base.replace(/\\+$/,''),values['Folder name'].replace(/\\+$/,''),values.Executable].filter(Boolean).join('\\')):
      [values[method===methods[2]?'File path':'File or folder path']]
    if(paths.length){
      const profile=paths.filter(p=>userRoot.test(p)),shared=paths.filter(p=>!userRoot.test(p))
      if(profile.length&&!shared.length&&(!registry||system))lines.push(systemGuard)
      const mixed=shared.length&&profile.length
      if(mixed)lines.push('$p=@('+shared.map(q)+')','if(!'+systemAccount+'){$p+='+profile.map(q)+'}')
      const one=paths.length===1,item=one?q(paths[0]):'$_'
      const p=paths.some(path=>path.includes('%'))?'([Environment]::ExpandEnvironmentVariables('+item+'))':item
      const test=verifyCopy()?'(Get-FileHash -L '+p+' -EA 0).Hash -eq'+q(draft().digest):
        method===methods[3]||anyVersion||(registry&&values['Check file version']==='No')?(registry?'[IO.File]::Exists('+p+')':'Test-Path -L '+p+' -EA 0'):
        '(gi -L '+p+' -EA 0).VersionInfo.FileVersionRaw '+version // The text form can carry words, as in "10.0.1 (WinBuild)".
      lines.push('if('+(one?test:(mixed?'$p':paths.map(q))+'|?{'+test+'}')+')'+detected)
    }
    return [...lines,'exit 1'].join('\n')
  }

  function detectionSummaryText(){
    const {method,scope,registry,bases,contains,versioned,key,anyVersion}=detectionOptions()
    if(detectionError())return method+' · '+detectionError()
    const parts=[method]
    const owner=markerOwner()
    if(owner)parts.push(owner.label)
    if(method===methods[5])parts.push(registryValuePath(),values['Value name'],values['Expected data']||'Any data',registryView())
    if(method===methods[6])parts.push(patched()?productCode():values['Product code'],detectionVersion(),patched()?'This version or newer':values['Version comparison'])
    if(method===methods[7])parts.push(meta().UpgradeCode,installedPublisher(),editionText(),detectionVersion(),values['Version comparison'])
    if(registry)parts.push(scope,key?'Uninstall key '+key:(contains?'Name contains ':versioned?'Name with version: ':'')+values['Display name'],key?'':installedPublisher())
    if(method===methods[2])parts.push(values['File path'])
    if(method===methods[3])parts.push(values['File or folder path'],verifyCopy()?'SHA-256':'Exists')
    if(registry||method===methods[2])parts.push(anyVersion?'':detectionVersion(),values['Version comparison'])
    if(bases.length)parts.push(values.Executable+' in '+bases.join(', ')+(!anyVersion&&values['Check file version']==='No'?' (any file version)':''))
    return parts.filter(Boolean).join(' · ')
  }

  function actionIssue(a){
    if(a.kind==='terminate'){
      const names=terminationNames(a.processes||'')
      if(!names.length)return ['processes','Enter process names such as app.exe without paths or wildcards.']
      const host=names.find(name=>/^(powershell|pwsh|invoke-appdeploytoolkit|msiexec|cmd)$/i.test(name))
      if(host)return ['processes','The deployment may use '+host+'.exe. Remove it from the list.']
    }
    if(a.kind==='command'){
      const issue=a.command?scriptIssue(a.command):'Enter a PowerShell command or select Cancel.'
      if(issue)return ['command',issue]
    }
    if(a.kind==='copy'){
      if(!active.includes(a.source))return ['source','Choose a file to copy.']
      if(!validFolder(a.destination))return ['destination','Enter a full folder path such as C:\\ProgramData\\Contoso.']
    }
    if(a.kind==='delete'&&!validFile(a.path))return ['path','Enter a full file path without wildcards.']
    if(a.kind==='folder'&&!validFolder(a.path))return ['path','Enter a full folder path.']
    if(a.kind==='shortcut'){
      if(!validFile(a.target))return ['target','Enter the full path to the installed file.']
      if(!validFile(a.path)||!a.path.toLowerCase().endsWith('.lnk'))return ['path','Enter a full shortcut path ending in .lnk.']
    }
    if(['set','unset'].includes(a.kind)){
      if(!validKey(a.key))return ['key','Enter a registry key such as HKLM\\Software\\Contoso.']
      if(!a.name)return ['name','Enter a value name.']
      if(a.kind==='set'&&!a.data)return ['data','Enter the data to store.']
      if(a.kind==='set'&&a.type==='DWord'&&(!/^\d+$/.test(a.data)||+a.data>4294967295))return ['data','Enter a whole number from 0 to 4294967295.']
    }
  }

  function stageError(start=0){
    if(!draft())return ''
    for(const [s,{items,editing}] of draft().stages.entries()){
      if(s<start||s>=start+2)continue
      if(items.some(actionProfileIssue))return 'An action in '+stageNames[s]+' uses a user profile. Choose User or use a device path.'
      if(editing)return 'Save or cancel your changes under '+stageNames[s]+'.'
      if(items.some(a=>a.kind==='copy'&&!active.includes(a.source)))return 'Edit or remove the file copy under '+stageNames[s]+'.'
      // Reopened projects can hold actions the form never checked.
      const issue=items.map(actionIssue).find(Boolean)
      if(issue)return 'Edit or remove an action under '+stageNames[s]+'. '+issue[1]
    }
    return ''
  }

  const transformIndex=()=>method()==='msi'&&active.includes(draft().transform)?draft().transform:null

  function expandFileTemplate(template){
    return template.replaceAll('{file}',()=>'"'+files[input.primary]+'"')
  }
  function hasCommandText(template){
    return !!template.replaceAll('{file}','').replaceAll('"','').trim()
  }
  function installError({preview=false}={}){
    if(!draft())return 'Choose a target file in Installation.'
    if(!sourceFiles[input.primary]?.size)return 'The target file is empty. Choose a different file.'
    if(['msi','msp'].includes(method())){
      const issue=dependencyIssue()||patchError()||msiSwitchError(draft().args[method()])
      if(issue)return issue
    }
    if(['cmd','custom'].includes(method())&&files[input.primary].includes('%'))return 'Rename the target file to remove the percent sign before using cmd.exe.'
    if(method()==='copy'&&!validFolder(draft().destination.trim()))return 'Enter a destination folder such as C:\\ProgramData\\Contoso.'
    if(method()==='custom'){
      const template=draft().custom
      if(!template.includes('{file}'))return 'Add {file} where the target path belongs.'
      if(!preview&&!hasCommandText(template))return 'Add a command or arguments to {file} in the command template.'
    }
    return ''
  }
  // The Intune command starts the native PSADT launcher on 64-bit Windows.
  // Start the target from Files so nested paths keep their package-relative meaning.
  function powerShellLaunch(){
    const {architecture,policy}=draft().ps
    const folder=architecture==='32-bit'?'SysWOW64':'System32'
    const executable='$env:SystemRoot\\'+folder+'\\WindowsPowerShell\\v1.0\\powershell.exe'
    const args=['-NoProfile','-NonInteractive']
    if(policy==='Bypass')args.push('-ExecutionPolicy Bypass')
    args.push('-File ".\\'+files[input.primary]+'"')
    const extra=draft().args.ps1?.trim()
    if(extra)args.push(extra)
    return {executable,arguments:args.join(' '),workingDirectory:'$adtSession.DirFiles'}
  }

  function installCommand(options){
    if(installError(options))return ''
    const d=draft(),file=files[input.primary],quoted='"'+file+'"',args=(d.args[d.method]||'').trim()
    const suffix=args?' '+args:'',mst=transformIndex()
    switch(d.method){
      case 'msi':{
        const full='msiexec /i '+quoted+(mst==null?'':' TRANSFORMS="'+files[mst]+'" TRANSFORMSSECURE=1')
        if(!patched())return full+msiDefaults+suffix
        return 'New installation\n'+full+' PATCH="'+files[d.patch]+'"'+msiDefaults+suffix+'\nExisting product '+productCode()+'\nmsiexec /update "'+files[d.patch]+'"'+msiDefaults+' REINSTALLMODE=ecmus REINSTALL=ALL'
      }
      case 'msp':return 'msiexec /update '+quoted+msiDefaults+' REINSTALLMODE=ecmus REINSTALL=ALL'+suffix
      case 'exe':return quoted+suffix
      case 'ps1':return 'powershell.exe '+powerShellLaunch().arguments
      case 'cmd':return 'cmd.exe /d /v:off /s /c "'+quoted+suffix+'"'
      case 'custom':return expandFileTemplate(d.custom)
      case 'copy':return 'Copy '+file+' to '+d.destination.trim()
    }
  }

  const processTarget=()=>['exe','ps1','cmd'].includes(method())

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

  function copiedPath(){
    const folder=draft()?.destination.trim()
    return folder&&input.primary!=null?folder.replace(/\\+$/,'')+'\\'+files[input.primary].split('\\').pop():''
  }

  function removalTemplate(){
    return draft().uninstall[method()]??'{file}'
  }

  function removalFiles(r){
    return active.filter(i=>extension(files[i])===(r.choice===2?'exe':'ps1'))
  }
  function removalSwitches(){
    const command=removalTemplate().trim()
    return /^[-/]/.test(command)?command:''
  }
  function executableRemoval(file,args){
    return ('".\\'+files[file]+'" '+args).trim()
  }

  function removalError({preview=false}={}){
    const r=removal()
    if(!r)return ''
    if(r.choice===0&&msiSwitchError(draft().removeArgs))return msiSwitchError(draft().removeArgs)
    if(r.choice===0&&!(method()==='msi'&&!draft().product)&&!validProductCode(draft().product))return 'Enter the MSI product code in braces or choose another method.'
    if(r.choice===1&&/[\\/]/.test(removeKey()))return 'Enter the key name only, without its registry path.'
    if(r.choice===1&&!removeKey()&&!removeName())return 'Enter the name shown in Installed apps.'
    if(r.choice===1&&!removeKey()&&!removeVendor())return 'Enter the publisher shown in Installed apps.'
    if((r.choice===2||r.choice===3)&&!removalFiles(r).includes(r.files[r.choice]))return 'Choose an uninstaller or add one in Source files.'
    if([2,3].includes(r.choice)&&!sourceFiles[r.files[r.choice]]?.size)return 'The uninstaller is empty. Choose a different file.'
    if(!preview&&r.choice===2&&method()==='exe'&&r.files[2]===input.primary&&!r.args[2]?.trim())return 'Enter uninstall arguments for the installer or choose another uninstaller.'
    if(r.choice===4){
      const template=removalTemplate().trim()
      if(!template)return 'Enter a removal command or choose another method.'
      if(removalSwitches())return 'Enter the program name before the arguments or choose Executable.'
      if(template.includes('{file}')&&files[input.primary].includes('%'))return 'Rename the target file to remove the percent sign before using cmd.exe.'
      if(!preview&&!hasCommandText(template))return 'Add uninstall arguments to {file} or enter a full removal command.'
    }
    if(r.choice===5&&!validFile(r.path??copiedPath()))return 'Enter the full path to the file to remove.'
    return ''
  }
  function removeCommand(options){
    const r=removal()
    if(!r||removalError(options))return ''
    const choice=r.choice
    if(choice===0){
      if(familyRule())return matchingMsiUninstall(draft().removeArgs)
      const target=productCode()||'"'+files[input.primary]+'"'
      return ('msiexec /x '+target+msiDefaults+' '+draft().removeArgs).trim()
    }
    if(choice===1){
      return Object.values(installedAppUninstall({scope:values['Install behaviour'],key:removeKey(),name:removeName(),vendor:removeVendor(),nsis:nsisApp()})).join('\n')
    }
    if(choice===4)return expandFileTemplate(removalTemplate().trim())
    if(choice===5)return "Remove-ADTFile -LiteralPath '"+(r.path??copiedPath()).replaceAll("'","''")+"'"
    if(choice===2)return executableRemoval(r.files[2],r.args[2]||'')
    const path='".\\'+files[r.files[choice]]+'"'
    const ps=powerShellRemoval()
    const host='%SystemRoot%\\'+(ps.architecture==='32-bit'?'SysWOW64':'System32')+'\\WindowsPowerShell\\v1.0\\powershell.exe'
    return ((choice===3?host+' -NoProfile -NonInteractive '+(ps.policy==='Bypass'?'-ExecutionPolicy Bypass ':'')+'-File ':'')+path+' '+(r.args[choice]||'')).trim()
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

  // The package reinstalls an older version that shares this product code. A patch has its own steps.
  const msiUpdate=()=>method()==='msi'&&!patched()&&meta().ProductCode&&numericVersion(padVersion(meta().Version||''))?{product:meta().ProductCode,version:meta().Version}:null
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

  function packageFields(){
    const d=draft(),r=removal()
    return {...values,'Target file':files[input.primary],'Package name':packageName(),
      'MSI product code':productCode(),'MSI upgrade code':meta().UpgradeCode||'',
      'Detection version':detectionVersion(),'Installed publisher':installedPublisher(),
      Transform:files[transformIndex()],'MSI patch':files[d.patch],Uninstaller:files[r.files[r.choice]]}
  }

  function upgradeWarnings(){
    const {upgrade}=input
    if(!upgrade)return []
    const prev=upgrade.metadata,now=meta(),d=draft(),warnings=[]
    const warn=(step,key,message)=>warnings.push({step,key,message})
    const changed=upgrade.replaced.has(input.primary),msi=changed&&method()==='msi'
    const rule=values['Detection method']
    if(msi&&prev.UpgradeCode&&prev.UpgradeCode.toLowerCase()!==now.UpgradeCode?.toLowerCase())
      warn(4,'MSI upgrade code','The upgrade code changed. Check that both installers belong to the same app.')
    if(msi&&prev.Architecture&&now.Architecture&&prev.Architecture!==now.Architecture)
      warn(1,'Architecture','The MSI architecture changed. Check the target devices.')
    const oldVersion=prev.Version||upgrade.before.Version
    if(changed&&now.Version&&numericVersion(oldVersion)&&numericVersion(now.Version)&&versionGreater(oldVersion,now.Version))
      warn(1,'Version','The new file has an older version. Check that you selected the intended release.')
    if(changed&&now.Version&&values.Version!==now.Version)
      warn(1,'Version','The file reports version '+now.Version+'. Check the saved app version.')
    if(changed&&!msi&&!now.Version&&values.Version===upgrade.before.Version)
      warn(1,'Version','The file has no readable version. Check the saved app version.')
    if(msi&&(!now.Version||!now.ProductCode||!now.Architecture))
      warn(1,'Target file','Some MSI details are missing. Check the version, architecture and product code.')
    if(method()==='msi'&&d.transform!=null&&(changed||upgrade.replaced.has(d.transform)))
      warn(2,'Transform','Check that the transform works with this MSI.')
    if(patched()&&(changed||upgrade.replaced.has(d.patch)))
      warn(2,'Patched version','Check the product code and installed version for this patch.')
    if(msi&&d.product&&d.product!==now.ProductCode)warn(3,'MSI product code','Check the saved uninstall code against the new MSI.')
    if(msi&&rule===methods[6]&&values['Product code']!==now.ProductCode)
      warn(4,'Product code','Check the saved detection code against the new MSI.')
    if(changed&&values['Detection version']!=null&&detectionVersion()!==(installedMetadata().Version||values.Version)&&![methods[3],methods[4],methods[5]].includes(rule)&&!detectionOptions().anyVersion)
      warn(4,'Detection version','Check the saved detection version against the new file.')
    if(changed&&now.Publisher&&values.Publisher!==now.Publisher)warn(1,'Publisher','The file lists '+now.Publisher+' as its publisher. Check the saved publisher.')
    if(changed&&now.Publisher&&[methods[0],methods[1],methods[7]].includes(rule)&&values['Installed publisher']!=null&&installedPublisher()!==now.Publisher)
      warn(4,'Installed publisher','Check the saved publisher against the new file.')
    if(changed&&now.Name&&[methods[0],methods[1]].includes(rule)&&d.displayEdited&&installedName()!==now.Name)
      warn(4,'Display name','Check the saved display name against the new file.')
    if(rule===methods[4])warn(4,'Custom script','Check the detection script for old paths, versions and product codes.')
    const stale=[...upgrade.replaced].filter(([i,path])=>path!==files[i]).map(([,path])=>path.split('\\').pop())
    if(changed&&oldVersion&&oldVersion!==values.Version)stale.push(oldVersion)
    if(msi&&prev.ProductCode&&prev.ProductCode!==now.ProductCode)stale.push(prev.ProductCode)
    const references=s=>s&&stale.some(token=>s.toLowerCase().includes(token.toLowerCase()))
    for(const step of [2,3]){
      const commands=step===2?[d.custom,d.args[d.method]]:[removalTemplate(),d.removeArgs,...Object.values(removal().args)]
      for(const stage of d.stages.slice(step===2?0:2,step===2?2:4))for(const a of stage.items)commands.push(a.command,a.path,a.target,a.data)
      if(commands.some(references))warn(step,'','Check '+titles[step].toLowerCase()+' actions for references to the previous file.')
    }
    if(rule===methods[3]&&references(values['File or folder path']))warn(4,'File or folder path','Update the path if the installed filename changed.')
    if(rule===methods[2]&&references(values['File path']))warn(4,'File path','Update the path if the installed filename changed.')
    if(removal().choice===5&&references(removal().path))warn(3,'File to remove','Check the filename in the removal path.')
    return warnings
  }

  return {
    systemInstall, patched, meta, familyRule, detectionVersion, installedName,
    installedPublisher, editionText, removeName, removeVendor, removeKey, nsisApp,
    productCode, identityDefault, patchError, registryView, powerShellRemoval, remainingSeconds,
    timingIssue, detectedMarker, markerOwner, markerError, markerCleanup, isCopiedFileRule,
    verifyCopy, defaultPackageName, packageName, detectionSuggestion, registryValuePath, detectionOptions,
    detectionError, scriptText, detectionSummaryText, actionIssue, stageError, transformIndex,
    installError, powerShellLaunch, installCommand, processTarget, codeError, returnCodeRows,
    copiedPath, removalTemplate, removalFiles, removalSwitches, removalError, removeCommand,
    processIssue, uxError, plan, outcomeEvent, intuneAppFields, programFields,
    downloadIssues, scriptName, msiUpdate, deploymentOptions, settingsText, packageFields,
    upgradeWarnings, intuneSettings
  }
}
