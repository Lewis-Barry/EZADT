import { show } from './navigation.js'
import { selectTarget } from './sources.js'
import { $ } from '../dom.js'
import { installPreview } from '../render/install.js'
import { settings, view, draft } from '../session.js'

function changeTarget(el){
  const file=el.value===''?null:+el.value
  switch(el.id){
    case 'removeMethod':settings.selectRemoval(+el.value);break
    case 'removeFile':settings.selectUninstaller(file);break
    case 'patchFile':settings.selectPatch(file);break
    case 'transformFile':settings.selectTransform(file);break
    case 'targetFile':selectTarget(file);break
    case 'installMethod':settings.selectMethod(el.value);break
  }
  show(el.id==='removeMethod'||el.id==='removeFile'?3:view.page)
  $('#'+el.id).focus()
}
function setInstallOpen(open){view.installOptions.set(draft(),open)}
function togglePowerShell(open){
  view.powerShellOptions.set(draft().ps,open)
  $('#installPreview').innerHTML=installPreview()
}
function resetOptions(){
  settings.resetOptions()
  setInstallOpen(true)
  show(2)
  $('#installOptions summary').focus()
}
function useInstallerForRemoval(){
  if(!settings.useInstallerForRemoval())return
  show(3)
  $('[data-key="Uninstallation arguments"]').focus()
}
function undoInstallerRemoval(){
  settings.undoInstallerRemoval()
  show(3)
  $('[data-key="Removal command"]').focus()
}

export {
  changeTarget, setInstallOpen, togglePowerShell, resetOptions, useInstallerForRemoval,
  undoInstallerRemoval
}
