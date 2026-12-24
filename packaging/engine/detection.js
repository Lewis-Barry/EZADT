import { psLiteral, readVersion } from '../core.js'
import {
  scopes, methods, validProductCode, userRoot, validKey, numericVersion, versionedName
} from './options.js'
import { systemGuard, detected, uninstallEntries, systemAccount } from './registry.js'

function detectionRules(input, identity, windowsInstaller, installationRules, actionRules){
  const {values, selectedRoots}=input
  const {
    draft, method, removal, systemInstall, patched, meta, familyRule, detectionVersion,
    installedName, installedPublisher, editionText, removeName, removeVendor, removeKey,
    productCode, comparisonVersion, registryView
  }=identity
  const {patchError, msiDetection}=windowsInstaller
  const {installError, copiedPath}=installationRules
  const {detectedMarker, markerOwner, markerError}=actionRules

  function automaticScope(){
    const scope=values['Installation scope']
    return systemInstall()&&scope===scopes[2]?scopes[0]:scope
  }
  // A replacement can reuse the index and filename while an older hash is pending.
  function isCopiedFileRule(){
    return method()==='copy'&&values['Detection method']===methods[3]&&!!copiedPath()&&
      values['File or folder path'].toLowerCase()===copiedPath().toLowerCase()
  }
  function verifyCopy(){
    return isCopiedFileRule()&&values['File check']!=='File exists'
  }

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

  return {
    isCopiedFileRule, verifyCopy, detectionSuggestion, registryValuePath, detectionOptions,
    detectionError, scriptText, detectionSummaryText
  }
}

export { detectionRules }
