// Shared decisions for the editor, review, download and PSADT generator.
const systemInstall=()=>values['Install behaviour']==='System'
const patched=()=>method()==='msp'||(method()==='msi'&&draft().patch!=null)
const meta=()=>draft()?.metadata||{}
const familyRule=()=>method()==='msi'&&!patched()&&values['Detection method']===methods[7]
const detectionVersion=()=>patched()?draft().patchedVersion:(values['Detection version']??meta().Version??values.Version).trim()
const installedName=()=>values['Display name'].trim()
const installedPublisher=()=>(values['Installed publisher']??meta().Publisher??values.Publisher).trim()
const editionText=()=>(values['Edition text']||'').trim()
const removeName=()=>(removal().name??(installedName()||values.Name)).trim()
const removeVendor=()=>(removal().vendor??installedPublisher()).trim()
const productCode=()=>(draft()?.product||meta().ProductCode||'').trim()
const numericVersion=value=>/^\d+(?:\.\d+){1,3}$/.test(value)&&value.split('.').every(n=>Number(n)<=2147483647)
function versionGreater(left,right){
  const a=left.split('.').map(Number),b=right.split('.').map(Number)
  for(let i=0;i<4;i++)if((a[i]||0)!==(b[i]||0))return (a[i]||0)>(b[i]||0)
  return false
}
function identityDefault(){
  if(method()==='msi'&&validProductCode(meta().ProductCode||'')){
    return validProductCode(meta().UpgradeCode||'')?methods[7]:methods[6]
  }
  return methods[0]
}
function resetIdentity(){
  values['Detection method']=identityDefault()
  values['Display name']=meta().Name||values.Name
  values['Product code']=meta().ProductCode||''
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
  const m=meta(),q=psLiteral,op=values['Version comparison']==='Exact version'?'-eq':'-ge'
  const roots=uninstallKeys(systemInstall()?'HKLM':'HKCU',m.Architecture)
  const edition=editionText()?' -and $entry.DisplayName -match [regex]::Escape('+q(editionText())+')':''
  return [
    "$wi = New-Object -ComObject WindowsInstaller.Installer -ErrorAction Stop",
    "$related = $wi.GetType().InvokeMember('RelatedProducts', 'GetProperty', $null, $wi, @("+q(m.UpgradeCode)+"))",
    '$codes = @('+q(m.ProductCode)+')',
    'for ($i = 0; $i -lt $related.Count; $i++) {',
    "    $codes += $related.GetType().InvokeMember('Item', 'GetProperty', $null, $related, @($i))",
    '}',
    '$matchedProducts = @(foreach ($code in ($codes | Sort-Object -Unique)) {',
    '    foreach ($root in @('+roots.join(', ')+')) {',
    '        $entry = Get-ItemProperty -LiteralPath ($root + $code) -ErrorAction SilentlyContinue',
    '        if ($entry -and $entry.Publisher -eq '+q(installedPublisher())+edition+' -and ($entry.DisplayVersion -as [version]) '+op+' [version]'+q(detectionVersion())+') {',
    '            $code',
    '            break',
    '        }',
    '    }',
    '})'
  ]
}
function uninstallKeys(hive,arch,suffix=''){
  const native=hive+':\\Software\\',tail='Microsoft\\Windows\\CurrentVersion\\Uninstall\\'+suffix
  const locations=hive==='HKCU'||!['x86','x64','ARM64'].includes(arch)
    ?['','WOW6432Node\\']:arch==='x86'?['WOW6432Node\\']:['']
  const keys=locations.map(w=>psLiteral(native+w+tail))
  if(arch==='x86'&&hive==='HKLM')return ["$(if ([Environment]::Is64BitOperatingSystem) { "+keys[0]+" } else { "+psLiteral(native+tail)+" })"]
  return keys
}
function msiDetection(){
  const guard=systemInstall()?[]:['if ([Security.Principal.WindowsIdentity]::GetCurrent().IsSystem) { exit 1 }']
  return [...guard,...familyLines(),"if ($matchedProducts.Count -eq 1) { Write-Output 'Detected'; exit 0 }",'exit 1'].join('\n')
}
function architectureNote(){
  const arch=meta().Architecture
  return arch&&values.Architecture!==arch?guidance('The MSI targets '+arch+'. Check the app architecture before packaging.','warning'):''
}
function automaticScope(){
  const scope=values['Installation scope']
  return systemInstall()&&scope===scopes[2]?scopes[0]:scope
}
function profileIssue(){
  if(!systemInstall())return ''
  const d=draft(),r=removal()
  if(method()==='copy'&&userRoot.test(d.destination))return 'The destination is in a user profile. Choose User in App information or select a device folder.'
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
function quietConfirmed(action){
  const d=draft(),r=removal()
  return action==='install'?d.exeConfirmed:r.exeConfirmed
}
function quietCheck(action){
  const verb=action==='install'?'installs':'uninstalls'
  return '<label class="row"><input type="checkbox" id="quiet-'+action+'" '+(quietConfirmed(action)?'checked ':'')+
    'onchange="confirmQuiet(this)">I verified that this command '+verb+' without prompts.</label>'
}
function confirmQuiet(input){
  const install=input.id==='quiet-install'
  if(install)draft().exeConfirmed=input.checked
  else removal().exeConfirmed=input.checked
}
function msiSwitchError(args){
  // Preserve PSADT defaults by accepting properties only. Quoted values may contain spaces.
  if(!/^(?:\s*[a-z_][\w.]*=(?:"(?:[^"]|"")*"|[^\s"]+)(?=\s|$))*\s*$/i.test(args||'')||
    /(?:^|\s)(?:REBOOT|REBOOTPROMPT|PATCH|TRANSFORMS|TRANSFORMSSECURE|UILEVEL)=/i.test(args||''))
    return 'Enter MSI properties such as ALLUSERS=1. The packager supplies the silent and restart options.'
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
  return JSON.stringify([sourceRevision,primary,packageName(),deploymentOptions(),scriptText(),intuneSettings(),returnCodeRows()])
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
  const clauses=registration?' -Path ':' -LiteralPath '
  const suffix=registration?'*':code
  const roots=uninstallKeys(hive,null,suffix).join(', ')
  const match=registration?' | Where-Object { $_.DisplayName -eq '+psLiteral(removeName())+' -and $_.Publisher -eq '+psLiteral(removeVendor())+' }':''
  return {
    label:registration?removeName()+' by '+removeVendor():code,
    script:'if (@(Get-ItemProperty'+clauses+roots+' -ErrorAction SilentlyContinue'+match+').Count -ne 1) { exit 1 }\n'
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

// The file is immutable for this source selection. Cache the digest per target,
// and ignore completions from sources that are no longer selected.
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
  d.hashing=true
  try{
    const hash=await crypto.subtle.digest('SHA-256',await sourceFiles[primary].arrayBuffer())
    d.digest=Array.from(new Uint8Array(hash),n=>n.toString(16).padStart(2,'0')).join('')
  }catch{
    d.hashError='Could not read the copied file. Choose the file again or select File exists.'
  }finally{
    d.hashing=false
  }
  if(d!==draft()||!verifyCopy()||job)return
  if(page===4)editDetection()
  if(page===6||page===7)show(page)
}
