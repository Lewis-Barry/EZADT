import { psLiteral, readVersion, padVersion } from '../../core.js'
import { validProductCode, numericVersion, versionGreater } from '../options.js'
import { uninstallPath, systemGuard, detected } from '../registry.js'

// Mirrors InstallParams, UninstallParams and SilentParams in the bundled config.
const msiDefaults=' REBOOT=ReallySuppress /QN'
function msiSwitchError(args){
  // Preserve PSADT defaults by accepting properties only. Quoted values may contain spaces.
  if(!/^(?:\s*[a-z_][\w.]*=(?:"(?:[^"]|"")*"|[^\s"]+)(?=\s|$))*\s*$/i.test(args||'')||
    /(?:^|\s)(?:REBOOT|REBOOTPROMPT|PATCH|TRANSFORMS|TRANSFORMSSECURE|UILEVEL)=/i.test(args||''))
    return 'Enter MSI properties such as ALLUSERS=1. EZADT supplies the silent and restart options.'
  return ''
}

function windowsInstaller(input, identity){
  const {values, files, active, sourceFiles}=input
  const {
    draft, method, systemInstall, patched, meta, installedPublisher, editionText, productCode,
    comparisonVersion
  }=identity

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

  const transformIndex=()=>method()==='msi'&&active.includes(draft().transform)?draft().transform:null
  // The package reinstalls an older version that shares this product code. A patch has its own steps.
  const msiUpdate=()=>method()==='msi'&&!patched()&&meta().ProductCode&&numericVersion(padVersion(meta().Version||''))?{product:meta().ProductCode,version:meta().Version}:null

  function msiCommand(quoted,suffix){
    const d=draft(),mst=transformIndex()
    if(d.method==='msp')return 'msiexec /update '+quoted+msiDefaults+' REINSTALLMODE=ecmus REINSTALL=ALL'+suffix
    const full='msiexec /i '+quoted+(mst==null?'':' TRANSFORMS="'+files[mst]+'" TRANSFORMSSECURE=1')
    if(!patched())return full+msiDefaults+suffix
    return 'New installation\n'+full+' PATCH="'+files[d.patch]+'"'+msiDefaults+suffix+'\nExisting product '+productCode()+'\nmsiexec /update "'+files[d.patch]+'"'+msiDefaults+' REINSTALLMODE=ecmus REINSTALL=ALL'
  }

  return {patchError, dependencyIssue, familyLines, msiDetection, transformIndex, msiUpdate, msiCommand}
}

export { msiSwitchError, windowsInstaller, msiDefaults }
