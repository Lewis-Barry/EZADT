// Intune limits the length of a detection script, so these use aliases, inline
// values and no optional spaces. The wrapper script keeps the readable forms.
const systemAccount='[Security.Principal.WindowsIdentity]::GetCurrent().IsSystem'
const systemGuard='if('+systemAccount+'){exit 1}'
const detected="{'Detected';exit}"
const uninstallPath=(root,name)=>'"'+root+'Microsoft\\Windows\\CurrentVersion\\Uninstall\\'+name+'"'
// Read entries from both registry views. The name is * or a validated product code.
const uninstallEntries=(hive,name)=>"'','WOW6432Node\\'|%{gp "+uninstallPath(hive+':\\Software\\${_}',name)+' -EA 0}'

export { systemAccount, systemGuard, detected, uninstallPath, uninstallEntries }
