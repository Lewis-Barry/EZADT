// Shared decisions for the editor, review, download and PSADT generator.
const systemInstall=()=>values['Install behaviour']==='System'
const patched=()=>method()==='msp'||(method()==='msi'&&draft().patch!=null)
const meta=()=>draft()?.metadata||{}
const familyRule=()=>method()==='msi'&&!patched()&&values['Detection method']===methods[7]
// MSI detection uses the installed identity even when the Intune label differs.
// Other targets default to the editable package version and publisher.
const installedMetadata=()=>extension(files[primary])==='msi'?meta():{}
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
const numericVersion=value=>/^\d+(?:\.\d+){1,3}$/.test(value)&&value.split('.').every(n=>Number(n)<=2147483647)
function versionGreater(left,right){
  const a=left.split('.').map(Number),b=right.split('.').map(Number)
  for(let i=0;i<4;i++)if((a[i]||0)!==(b[i]||0))return (a[i]||0)>(b[i]||0)
  return false
}
function identityDefault(){
  if(method()==='msi'&&validProductCode(meta().ProductCode||'')){
    return methods[6]
  }
  return methods[0]
}
function resetIdentity(){
  values['Detection method']=identityDefault()
  values['Display name']=meta().Name||values.Name
  values['Product code']=meta().ProductCode||''
  values['Name match']='Name with version'
  values['Version comparison']='This version or newer'
  values['Installation scope']=systemInstall()?scopes[0]:scopes[1]
  for(const key of ['Detection version','Installed publisher','Edition text','Registry view','File check'])delete values[key]
  for(const key of ['Registry key','Value name','Expected data','File path','File or folder path','Folder name','Executable','Custom script'])values[key]=''
  values['Check file version']='Yes'
  extraPaths=[]
  selectedRoots.clear()
  roots.forEach(root=>selectedRoots.add(root))
  if(draft()){
    delete draft().markerChanged
    delete draft().linkedRule
    draft().manualDetection=false
    draft().displayEdited=draft().productEdited=false
  }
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
function patchFields(){
  return field('MSI product code')+field('Patched version')+
    note(method()==='msi'?'Existing installations receive the patch. New installations receive the MSI and patch together. Removal uninstalls the app.':
      'Install the base MSI first. Supply a removal command for this patch.')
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
function dependencyPicker(id,list,selected){
  if(!list.length&&selected==null)return ''
  const options=[['','None'],...list.map(i=>[i,files[i]])]
  if(selected!=null&&!list.includes(selected))options.push([selected,'Missing file · '+files[selected]])
  return targetSelect(id,options,selected??'')
}

// Resolve related MSI products in the chosen account and registry view. Return
// only product codes matching the publisher and version for both operations.
function familyLines(){
  const m=meta(),q=psLiteral,op=detectionOptions().operator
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
function msiDetection(operator){
  const m=meta(),q=psLiteral,hive=systemInstall()?'HKLM':'HKCU',both=bothViews(hive,m.Architecture)
  // The outer filter keeps a product when a view passes, so each view name must be a non-empty string.
  const root=hive+':\\Software'+(both?'${_}':m.Architecture==='x86'?"\\$('WOW6432Node\\'*[Environment]::Is64BitOperatingSystem)":'\\')
  const entry='($e=gp -L '+uninstallPath(root,'$p')+' -EA 0)-and$e.Publisher -eq'+q(installedPublisher())+
    (editionText()?'-and$e.DisplayName -match[regex]::Escape('+q(editionText())+')':'')+
    '-and'+readVersion('$e.DisplayVersion')+operator+q(comparisonVersion())
  return [...(systemInstall()?[]:[systemGuard]),
    '$w=New-Object -com WindowsInstaller.Installer -EA 1',
    '$c=,'+q(m.ProductCode),
    '$c+=$w.RelatedProducts('+q(m.UpgradeCode)+')',
    'if(@($c|sort -u|?{$p=$_;'+(both?"'\\','\\WOW6432Node\\'|?{"+entry+'}':entry)+'}).Count -eq 1)'+detected,
    'exit 1'].join('\n')
}
function architectureNote(){
  const arch=meta().Architecture
  return arch&&values.Architecture!==arch?guidance('The MSI targets '+arch+'. Check the app architecture before packaging.','warning'):''
}
function silentNote(){
  return method()==='exe'&&!draft().args.exe?.trim()?guidance(files[primary]+' has no installation arguments. Check that it installs silently or add arguments in Installation.','warning'):''
}
// An unclosed bracket or quote in an action stops the whole deployment script from loading.
// shortcut: checks brackets, quotes and continued lines only, use a PowerShell parser if other syntax errors matter.
function scriptIssue(source){
  const text=source.trim(),open=[]
  const comment=/<#[\s\S]*?#>|(?<![^\s;(){}|&,])#[^\r\n]*/y
  const literal=/@['\u2018-\u201b][ \t]*\r?\n(?:[\s\S]*?\n)?['\u2018-\u201b]@|@["\u201c-\u201e][ \t]*\r?\n(?:[\s\S]*?\n)?["\u201c-\u201e]@|['\u2018-\u201b](?:[^'\u2018-\u201b]|['\u2018-\u201b]{2})*['\u2018-\u201b]|\$\{[^}]*\}|`[\s\S]|(?<=\s)--%[^\r\n]*/y
  const unclosed=/@['"\u2018-\u201b\u201c-\u201e][ \t]*\r?\n/y
  // Elsewhere, such as in C:\a[1, a square bracket is ordinary text.
  const index=/(?<=(?:^|[=({[;,|\n])\s*|\$\w+(?:[:.]\w+)*|[)\]])\[/y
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
    if(skip(unclosed))return scriptError
    if(skip(index)){open.push(']');last='[';continue}
    const c=text[i]
    if(/['\u2018-\u201b]/.test(c)||text.startsWith('<#',i)||/[)}]/.test(c)&&open.pop()!==c)return scriptError
    if(/["\u201c-\u201e]/.test(c))open.push('"')
    else if(c==='(')open.push(')')
    else if(c==='{')open.push('}')
    else if(c===']'&&open.at(-1)===c)open.pop()
    if(c.trim())last=c
    i++
  }
  return open.length||/[`|,]/.test(last)?scriptError:''
}
const scriptError='Finish the command. A bracket, quotation mark or line is incomplete.'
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
function msiSwitchError(args){
  // Preserve PSADT defaults by accepting properties only. Quoted values may contain spaces.
  if(!/^(?:\s*[a-z_][\w.]*=(?:"(?:[^"]|"")*"|[^\s"]+)(?=\s|$))*\s*$/i.test(args||'')||
    /(?:^|\s)(?:REBOOT|REBOOTPROMPT|PATCH|TRANSFORMS|TRANSFORMSSECURE|UILEVEL)=/i.test(args||''))
    return 'Enter MSI properties such as ALLUSERS=1. EZADT supplies the silent and restart options.'
  return ''
}
function processConflict(apps,close){
  const blocked=new Set(['msiexec','powershell','pwsh','cmd','invoke-appdeploytoolkit'])
  const target=file=>{if(file&&/\.exe$/i.test(file))blocked.add(file.split('\\').pop().slice(0,-4).toLowerCase())}
  if(applies(close.scope,'Install')&&['exe','custom'].includes(method()))target(files[primary])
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
// Navigation does not invalidate a completed build. Compare only packaging
// inputs, excluding open panels, scroll position and other presentation state.
function buildSignature(){
  return JSON.stringify([sourceRevision,primary,projectSettings(),deploymentOptions(),scriptText(),intuneSettings(),returnCodeRows()])
}

// Windows ignores case in registry names and paths, and HKLM:\ means HKLM\.
const markerKey=s=>s.replace(':\\','\\').toLowerCase()
function detectedMarker(){
  if(!draft()||patched())return
  const key=markerKey
  return draft().stages[1].items.findLast(a=>
    (values['Detection method']===methods[5]&&a.kind==='set'&&key(a.key)===key(values['Registry key'].trim())&&
      a.name.toLowerCase()===values['Value name'].toLowerCase()&&registryView()==='Native')||
    (values['Detection method']===methods[3]&&a.kind==='shortcut'&&key(a.path)===key(values['File or folder path'])))
}
function needsCleanup(marker){
  const same=(a,b)=>markerKey(a)===markerKey(b)
  return !draft().stages[3].items.some(a=>marker.kind==='set'?
    a.kind==='unset'&&same(a.key,marker.key)&&same(a.name,marker.name):a.kind==='delete'&&same(a.path,marker.path))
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
async function readCopyHash(){
  const d=draft()
  if(method()!=='copy'||values['File check']==='File exists'||d.digest||d.hashing||d.hashError||!sourceFiles[primary])return
  const file=sourceFiles[primary]
  d.hashing=file
  try{
    const hash=await crypto.subtle.digest('SHA-256',await file.arrayBuffer())
    if(d.hashing!==file)return
    d.digest=Array.from(new Uint8Array(hash),n=>n.toString(16).padStart(2,'0')).join('')
  }catch{
    if(d.hashing!==file)return
    d.hashError='Could not read the copied file. Choose the file again or select File exists.'
  }finally{
    if(d.hashing===file)d.hashing=false
  }
  if(d!==draft()||!verifyCopy()||job)return
  if(page===4)editDetection()
  if(page===6||page===7)show(page)
}

function detectionOptions(){
  const patch=patched(),method=patch?methods[6]:values['Detection method'],scope=automaticScope()
  const auto=method===methods[0],registry=auto||method===methods[1]
  const saved=values['Version comparison']
  const comparison=patch||(!auto&&saved==='Any version')?'This version or newer':saved
  const exact=comparison==='Exact version'
  const operator=exact?'-eq':'-ge'
  const product=patch?productCode():values['Product code']?.trim()
  const user=scope!==scopes[0],system=scope!==scopes[1]
  const bases=auto?[...(user&&values.Executable.trim()?selectedRoots:[]),...extraPaths.filter(p=>user||!userRoot.test(p))]:[]
  const flexible=auto&&removal()?.choice!==1
  const contains=flexible&&values['Name match']==='Contains'
  const versioned=flexible&&values['Name match']==='Name with version'
  // Installed app removal by key identifies the app the same way here.
  const key=registry&&removal()?.choice===1&&removeKey()
  const byName=registry&&!key,byPublisher=byName||method===methods[7]
  const anyVersion=auto&&comparison==='Any version'
  const usesVersion=!anyVersion&&![methods[3],methods[4],methods[5]].includes(method)
  const versionField=patch?'Patched version':usesVersion?'Detection version':null
  return {method,patch,product,comparison,exact,operator,versionField,byName,byPublisher,scope,auto,registry,user,system,bases,flexible,contains,versioned,key,anyVersion}
}
const userRoot=/%(?:localappdata|appdata|userprofile|homepath|onedrive(?:consumer|commercial)?)%/i
function detectionError(){
  const {method,patch,product,registry,user,bases,flexible,key,versionField}=detectionOptions()
  if(patch)return patchError()
  if(markerError())return markerError()
  if(method===methods[4]){
    const script=values['Custom script'].replace(/#.*$/gm,'').trim()
    if(!script)return 'Paste a PowerShell detection script.'
    if(/^(?:exit\s+0|return)\s*;?$/i.test(script))return 'This script writes no output. Write a message and exit with code 0 when the app is present.'
    return ''
  }
  if(method===methods[0]&&systemInstall()&&extraPaths.some(path=>userRoot.test(path)))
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
  if(method===methods[6]&&productCode()&&product.toLowerCase()!==productCode().toLowerCase())return 'The product code differs from the selected MSI. Use its product code or change the removal settings.'
  if(method===methods[6]&&!validProductCode(product))return 'Enter the MSI product code in braces.'
  if(registry&&!key&&!flexible&&!installedPublisher())return 'Enter the publisher shown in Installed apps.'
  if(registry&&!key&&!values['Display name'].trim())return 'Enter the app name shown in Windows Settings.'
  if(versionField&&!numericVersion(comparisonVersion())){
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
