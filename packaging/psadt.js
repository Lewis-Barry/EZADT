// PSAppDeployToolkit 4.1.8, official Template_v4.zip, unchanged on disk.
// Only the editable front end is customised. The signed module stays byte-for-byte intact.
'use strict';
const PSADT_SHA256 = '50cb8d32973fc7648060a48cad63912ecb5caca5a70754f37e83aa06bd380283';
const LAUNCHER = 'Invoke-AppDeployToolkit.exe';
const FRONTEND = 'Invoke-AppDeployToolkit.ps1';

function windowsPath(path) {
  return '(Join-Path $adtSession.DirFiles ' + psLiteral(path) + ')';
}
function expanded(path) {
  return '([Environment]::ExpandEnvironmentVariables(' + psLiteral(path) + '))';
}
function argumentsFor(args) {
  return args?.trim() ? ' -ArgumentList ' + psLiteral(args.trim()) : '';
}
function processLine(file, args, wait=false) {
  return 'Start-ADTProcess -FilePath ' + file + ' -WorkingDirectory $adtSession.DirFiles' +
    argumentsFor(args) + (wait?' -WaitForChildProcesses':'') + ' -ErrorAction Stop';
}
function cmdLine(command,wait) {
  return processLine('$env:ComSpec','/d /v:off /s /c "'+command+'"',wait);
}
function fileCopy(path,destination) {
  // LiteralPath avoids wildcard expansion in source names such as Setup[1].xml.
  return [
    '$destination = ' + expanded(destination),
    '[void][IO.Directory]::CreateDirectory($destination)',
    'Copy-Item -LiteralPath '+windowsPath(path)+' -Destination $destination -Force -ErrorAction Stop'
  ];
}
function deploymentAction(a) {
  switch (a.kind) {
    case 'command': return [a.command]; // Explicit PowerShell editor only.
    case 'terminate': {
      const names=terminationNames(a.processes);
      if(!names.length)throw Error('Enter at least one valid process name.');
      return ['Get-Process | Where-Object { $_.ProcessName -in @('+names.map(psLiteral).join(', ')+') } | Stop-Process -Force -Confirm:$false -ErrorAction Stop'];
    }
    case 'copy': return fileCopy(a.file,a.destination);
    case 'folder': return ['New-ADTFolder -Path '+expanded(a.path)+' -ErrorAction Stop'];
    case 'delete': return ['Remove-ADTFile -LiteralPath '+expanded(a.path)+' -ErrorAction Stop'];
    case 'shortcut': return ['New-ADTShortcut -Path '+expanded(a.path)+' -TargetPath '+expanded(a.target)+' -ErrorAction Stop'];
    case 'set':
    case 'unset': {
      const key = ' -Key '+psLiteral(a.key.replace(':\\','\\'))+' -Name '+psLiteral(a.name);
      if(a.kind==='unset')return ['Remove-ADTRegistryKey'+key+' -ErrorAction Stop'];
      const type=a.type==='DWord'?'DWord':'String';
      const value=type==='DWord'?String(Number(a.data)|0):psLiteral(a.data);
      return ['Set-ADTRegistryKey'+key+' -Type '+type+' -Value '+value+' -ErrorAction Stop'];
    }
    default: throw Error('An action is missing. Check the installation and removal steps.');
  }
}
function registeredProduct(d,code) {
  const paths=['','WOW6432Node\\'].map(view=>psLiteral((d.system?'HKLM':'HKCU')+':\\Software\\'+view+'Microsoft\\Windows\\CurrentVersion\\Uninstall\\'+code));
  return '@(Get-ItemProperty -LiteralPath '+paths.join(', ')+' -ErrorAction SilentlyContinue)';
}
function msiInstallation(d,target) {
  const install='Start-ADTMsiProcess -Action Install -FilePath '+target+
    (d.transform?' -Transforms '+windowsPath(d.transform):'')+
    (d.patch?' -Patches '+windowsPath(d.patch):'')+msiProperties(d.args)+' -ErrorAction Stop';
  if(!d.patch&&!d.update)return [install];
  // PSADT skips an installed product code. A newer MSI with the same code needs a reinstall from its own source.
  // Windows Installer reapplies the original transforms and accepts no new ones.
  if(!d.patch)return [
    '$olderProduct = '+registeredProduct(d,d.update.product)+' | Where-Object { '+readVersion('$_.DisplayVersion')+' -lt [version]'+psLiteral(padVersion(d.update.version))+' }',
    'if ($olderProduct) {',
    '    Start-ADTMsiProcess -Action Repair -RepairMode Reinstall -RepairFromSource -FilePath '+target+msiProperties(d.args)+' -ErrorAction Stop',
    '} else {',
    '    '+install,
    '}'
  ];
  if(!d.patchProduct||!d.patchedVersion)throw Error('Enter the MSI product code and patched version.');
  const query=registeredProduct(d,d.patchProduct);
  const patch='Start-ADTMsiProcess -Action Patch -FilePath '+windowsPath(d.patch)+
    (d.method==='msp'?msiProperties(d.args):'')+' -ErrorAction Stop';
  return [
    '$requiredVersion = [version]'+psLiteral(padVersion(d.patchedVersion)),
    '$baseProducts = '+query,
    "if ($baseProducts.Count -gt 1) { throw 'Multiple MSI registrations found. Check the product code.' }",
    'if (!$baseProducts.Count) {',
    '    '+(d.method==='msp'?"throw 'Install the base MSI before applying this patch.'":install),
    '} elseif ('+readVersion('$baseProducts[0].DisplayVersion')+' -lt $requiredVersion) {',
    '    '+patch,
    '}',
    '$updatedProducts = '+query,
    'if ($updatedProducts.Count -ne 1 -or '+readVersion('$updatedProducts[0].DisplayVersion')+' -lt $requiredVersion) {',
    "    throw 'Windows Installer did not register the required patched version. Check the patch and MSI log.'",
    '}'
  ];
}
function installationLines(d) {
  const target=windowsPath(d.target);
  switch(d.method) {
    case 'msi':
    case 'msp':return msiInstallation(d,target);
    case 'exe':return [processLine(target,d.args,d.wait)];
    case 'ps1':return [processLine('"'+d.ps.executable+'"',d.ps.arguments,d.wait)];
    case 'cmd':
    case 'custom':return [cmdLine(d.command,d.wait)];
    case 'copy':return fileCopy(d.target,d.destination);
    default:throw Error('Choose an installation method.');
  }
}
function removalLines(r) {
  switch(r.choice) {
    case 0:{
      const uninstall='Start-ADTMsiProcess -Action Uninstall ';
      const suffix=msiProperties(r.args)+' -ErrorAction Stop';
      if(r.family)return [
        ...r.family,
        "if ($matchedProducts.Count -gt 1) { throw 'Multiple matching MSI releases found. Select a product code.' }",
        'if ($matchedProducts.Count -eq 1) {',
        '    '+matchingMsiUninstall(r.args),
        '}'
      ];
      return [uninstall+(r.product?'-ProductCode '+psLiteral(r.product):'-FilePath '+windowsPath(r.target))+suffix];
    }
    case 1:{
      const hive=r.scope==='User'?'HKEY_CURRENT_USER':'HKEY_LOCAL_MACHINE';
      return [
        // An uninstall key name is exact. Display names and publishers vary between releases.
        '$matchesFound = @(Get-ADTApplication '+(r.key?'':'-Name '+psLiteral(r.name)+' -NameMatch Exact ')+'-IncludeUpdatesAndHotfixes'+
          ' | Where-Object { '+(r.key?'$_.PSChildName -eq '+psLiteral(r.key)+' -and ':r.vendor?'$_.Publisher -eq '+psLiteral(r.vendor)+' -and ':'')+
          '$_.PSPath -like '+psLiteral('*Registry::'+hive+'\\*')+' })',
        'if ($matchesFound.Count) {',
        "    if ($matchesFound.Count -ne 1) { throw 'Multiple installed apps match. Check the "+(r.key?'uninstall key':'name and publisher')+".' }",
        '    $app = $matchesFound[0]',
        "    if (!$app.WindowsInstaller -and !$app.QuietUninstallStringFilePath) { throw 'No silent uninstaller found.' }",
        "    if ($app.WindowsInstaller -and !$app.ProductCode) { throw 'Missing MSI product code.' }",
        ...(r.blocked?.length?[
          '    if (!$app.WindowsInstaller -and [IO.Path]::GetFileName($app.QuietUninstallStringFilePath) -in @('+r.blocked.map(psLiteral).join(', ')+')) {',
          "        throw 'The list of blocked apps includes the silent uninstaller. Change Close applications.'",
          '    }'
        ]:[]),
        // Internal EXE calls do not update the session. Collect the child result
        // and classify it explicitly, including retry and reboot requests.
        "    $removed = Uninstall-ADTApplication -InstalledApplication $app -PassThru -IgnoreExitCodes '*' -ErrorAction Stop",
        "    if ($null -eq $removed.ExitCode) { throw 'The uninstaller returned no result. Check the deployment log.' }",
        '    $adtSession.SetExitCode($removed.ExitCode)',
        '    if ($removed.ExitCode -notin $adtSession.AppSuccessExitCodes -and $removed.ExitCode -notin $adtSession.AppRebootExitCodes) {',
        '        throw "Uninstallation failed with code $($removed.ExitCode). Check the deployment log."',
        '    }',
        '}'
      ];
    }
    case 2:return [processLine(windowsPath(r.file),r.args)];
    case 3:{
      const folder=r.ps?.architecture==='32-bit'?'SysWOW64':'System32';
      const policy=r.ps?.policy==='Bypass'?' -ExecutionPolicy Bypass':'';
      return [processLine('"$env:SystemRoot\\'+folder+'\\WindowsPowerShell\\v1.0\\powershell.exe"',
        ('-NoProfile -NonInteractive'+policy+' -File ".\\'+r.file+'" '+r.args).trim())];
    }
    case 4:return [cmdLine(r.command)];
    case 5:return ['Remove-ADTFile -LiteralPath '+expanded(r.path)+' -ErrorAction Stop'];
    default:throw Error('Choose an uninstallation method.');
  }
}
function notify(event) {
  if(!event)return [];
  const icon=event.icon==='Information'?'Info':event.icon;
  return [
    '$ui = (Get-ADTConfig).UI',
    'try {',
    '    $ui.BalloonNotifications = $true',
    '    Show-ADTBalloonTip -Force -NoWait -BalloonTipTitle '+psLiteral(event.title)+' -BalloonTipText '+psLiteral(event.message)+' -BalloonTipIcon '+psLiteral(icon)+' -ErrorAction Continue',
    '} finally { $ui.BalloonNotifications = $false }'
  ];
}
function deploymentFunction(d,p) {
  const index=p.install?0:2;
  const lines=['$adtSession.InstallPhase = "Pre-$($adtSession.DeploymentType)"'];
  if(p.close){
    const c=d.close;
    const apps=c.apps.map(a=>'@{ Name = '+psLiteral(a.name.trim())+(a.description?' ; Description = '+psLiteral(a.description):'')+' }');
    if(p.prompt)lines.push('(Get-ADTStringTable).CloseAppsPrompt.CustomMessage = '+psLiteral(c.message));
    lines.push('Show-ADTInstallationWelcome -CloseProcesses @('+apps.join(', ')+')'+
      (c.block?' -BlockExecution':'')+(p.prompt?' -CustomText -CloseProcessesCountdown '+Number(c.seconds):' -Silent')+
      (p.defer?' -AllowDeferCloseProcesses -DeferTimes '+Number(c.times)+' -DeferRunInterval ([TimeSpan]::FromMinutes('+Number(c.interval)+'))':''));
  }
  lines.push(...notify(p.events.start));
  if(p.progress)lines.push('Show-ADTInstallationProgress -Title '+psLiteral(d.progress.title)+' -StatusMessage '+
    psLiteral(p.install?d.progress.message:d.progress.remove)+(d.progress.top?'':' -NotTopMost'));
  lines.push(...d.stages[index].flatMap(deploymentAction),
    '$adtSession.InstallPhase = $adtSession.DeploymentType',
    ...(p.install?installationLines(d):removalLines(d.removal)),
    '$installerCode = $adtSession.GetExitCode()',
    '$adtSession.InstallPhase = "Post-$($adtSession.DeploymentType)"',
    ...d.stages[index+1].flatMap(deploymentAction),
    '$adtSession.SetExitCode($installerCode)');
  if(p.progress)lines.push('Close-ADTInstallationProgress');
  if(p.restart&&d.softReboot.length)lines.push(
    'if ($installerCode -in @('+d.softReboot.join(', ')+') -and (Get-ADTLoggedOnUser | Where-Object IsActiveUserSession)) {',
    '    (Get-ADTStringTable).RestartPrompt.CustomMessage = '+psLiteral(d.restart.message),
    '    Show-ADTInstallationRestartPrompt -CustomText -CountdownSeconds '+Number(d.restart.seconds)+' -CountdownNoHideSeconds '+Math.min(60,Number(d.restart.seconds)),
    '}');
  for(const [event,operator] of [[p.events.restart,'-contains'],[p.events.success,'-notcontains']]){
    if(event)lines.push('if ($adtSession.AppRebootExitCodes '+operator+' $installerCode) {',
      ...notify(event).map(line=>'    '+line),'}');
  }
  return 'function '+p.type+'-ADTDeployment\n{\n    '+lines.join('\n    ')+'\n}';
}
function setProperty(text,key,expression) {
  const pattern=new RegExp('^( +)'+key+' = .*$', 'm');
  if(!pattern.test(text))throw Error('The toolkit template is missing '+key+'. Restore the original ZIP.');
  return text.replace(pattern,(_,space)=>space+key+' = '+expression);
}
function deploymentScript(template,d) {
  const start=template.indexOf('[CmdletBinding()]');
  const functions=template.indexOf('function Install-ADTDeployment');
  const end=template.indexOf('$ErrorActionPreference =');
  if(start<0||functions<start||end<functions)throw Error('Restore the PSADT 4.1.8 template.');
  let head=template.slice(start,functions).replace("'Install', 'Uninstall', 'Repair'","'Install', 'Uninstall'");
  const vars={
    AppVendor:psLiteral(d.publisher),AppName:psLiteral(d.name),AppVersion:psLiteral(d.version),
    AppArch:psLiteral(d.arch),AppScriptAuthor:psLiteral('EZADT'),
    AppScriptDate:psLiteral(new Date().toISOString().slice(0,10)),
    AppSuccessExitCodes:'@('+d.success.join(', ')+')',AppRebootExitCodes:'@('+d.reboot.join(', ')+')',
    RequireAdmin:d.system?'$true':'$false'
  };
  for(const [k,v] of Object.entries(vars))head=setProperty(head,k,v);
  let tail=template.slice(end);
  const failures=d.plans.filter(p=>p.events.failure).map(p=>[
    "if ($adtSession.DeploymentType -eq '"+p.type+"') {",...notify(p.events.failure),'}'
  ].join('\n    '));
  // Do not let a successful installer mask a failed post-installation action.
  tail=tail.replace('Close-ADTSession -ExitCode 60001',()=>[
    ...failures,'$failureCode = $adtSession.GetExitCode()',
    'if (!$failureCode -or $failureCode -in $adtSession.AppSuccessExitCodes -or $failureCode -in $adtSession.AppRebootExitCodes) { $failureCode = 60001 }',
    '$adtSession.SetExitCode($failureCode)',
    'Close-ADTSession -ExitCode $failureCode'
  ].join('\n    '));
  return ['# Generated with EZADT from PSAppDeployToolkit 4.1.8',head.trim(),
    ...d.plans.map(p=>deploymentFunction(d,p)),tail.trim()].join('\n\n')+'\n';
}
async function wrapDeployment(entries,d,archive) {
  checkFiles(entries);
  checkSetup(entries,d.target.replaceAll('\\','/'));
  if(d.method==='msi'||d.method==='msp'){
    for(const path of [d.transform,d.patch])if(path)checkSetup(entries,path.replaceAll('\\','/'));
  }
  const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',archive)),n=>n.toString(16).padStart(2,'0')).join('');
  if(hash!==PSADT_SHA256)throw Error('The toolkit checksum does not match. Reload the page and try again.');
  const kit=fflate.unzipSync(new Uint8Array(archive));
  const decode=path=>new TextDecoder().decode(kit[path]);
  const encode=text=>new TextEncoder().encode('\ufeff'+text.replace(/\r?\n/g,'\r\n'));
  const script=deploymentScript(decode(FRONTEND),d);
  kit[FRONTEND]=encode(script);
  delete kit['Files/Add Setup Files Here.txt'];
  delete kit['SupportFiles/Add Supporting Files Here.txt'];
  // PSADT sends automatic balloons for progress. Enable them only during explicit notifications.
  let config=setProperty(decode('Config/config.psd1'),'BalloonNotifications','$false');
  const b=d.brand;
  const image=(path,data)=>{kit['Assets/'+path]=Uint8Array.from(atob(data.split(',')[1]),c=>c.charCodeAt(0));};
  if(b.on){
    if(b.appIcon)image('AppIcon.png',b.appIcon);
    config=setProperty(config,'DialogStyle',psLiteral(b.style));
    if(/[$`]/.test(b.org))throw Error('Remove dollar signs and backticks from the organisation name.');
    if(b.org.trim())config=setProperty(config,'CompanyName',psLiteral(b.org.trim()));
    if(b.style==='Classic'){
      if(b.banner)image('Banner.Classic.png',b.banner);
    }else{
      if(!b.useDefault)config=setProperty(config,'FluentAccentColor','0xFF'+b.accent.slice(1));
      if(b.darkIcon){
        image('AppIcon.Dark.png',b.darkIcon);
        config=setProperty(config,'LogoDark',psLiteral('..\\Assets\\AppIcon.Dark.png'));
      }
    }
  }
  kit['Config/config.psd1']=encode(config);
  const output=Object.entries(kit).map(([path,bytes])=>({path,file:new Blob([bytes])}));
  output.push(...entries.map(({path,file})=>({path:'Files/'+path,file})));
  return output;
}
