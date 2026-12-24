// The Intune command starts the native PSADT launcher on 64-bit Windows.
// Start the target from Files so nested paths keep their package-relative meaning.
function powerShellProcess(file,ps,extra){
  const {architecture,policy}=ps
  const folder=architecture==='32-bit'?'SysWOW64':'System32'
  const executable='$env:SystemRoot\\'+folder+'\\WindowsPowerShell\\v1.0\\powershell.exe'
  const args=['-NoProfile','-NonInteractive']
  if(policy==='Bypass')args.push('-ExecutionPolicy Bypass')
  args.push('-File ".\\'+file+'"')
  if(extra)args.push(extra)
  return {executable,arguments:args.join(' '),workingDirectory:'$adtSession.DirFiles'}
}

function processCommand(method,quoted,suffix,launch){
  if(method==='exe')return quoted+suffix
  if(method==='ps1')return 'powershell.exe '+launch().arguments
  if(method==='cmd')return 'cmd.exe /d /v:off /s /c "'+quoted+suffix+'"'
}

export { powerShellProcess, processCommand }
