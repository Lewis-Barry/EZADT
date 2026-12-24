import { padVersion } from '../core.js'
import { defaultRemoval, methods, extension, validProductCode } from './options.js'

function identity(input){
  const {values, files}=input

  const draft = () => input.draft
  const method = () => draft()?.method
  const removal = () => draft() ? draft().removals[method()] ?? defaultRemoval(method(),input.primary) : null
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

  function registryView(){
    return values['Registry view']??(method()==='ps1'&&draft().ps.architecture==='32-bit'?'32-bit':'Native')
  }

  return {
    draft, method, removal, systemInstall, patched, meta, familyRule, installedMetadata,
    detectionVersion, installedName, installedPublisher, editionText, removeName, removeVendor,
    removeKey, nsisApp, productCode, comparisonVersion, identityDefault, registryView
  }
}

export { identity }
