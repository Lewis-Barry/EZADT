import * as scan from '../engine/installers/scan.js'
import { sourceFiles, currentProject, view, removal, draft, method } from './session.js'

const wingetStates=new WeakMap()
const winget=()=>sourceFiles[currentProject.primary]&&wingetStates.get(sourceFiles[currentProject.primary])
// A file scan checks WinGet in the background. Ask WinGet replaces that result.
const wingetScopes=new WeakMap()
const wingetFound=()=>winget()?.result||wingetScopes.get(sourceFiles[currentProject.primary])
// Scan Local File: list the arguments an installer reveals, without running or uploading it.
const scanStates=new WeakMap()
// Uninstallation scans the file chosen as the uninstaller.
const scanTarget=()=>view.page===3&&removal().choice===2?removal().files[2]??null:currentProject.primary
const scanSource=()=>sourceFiles[scanTarget()]
const scanned=()=>scanSource()&&scanStates.get(scanSource())
const scanKey=()=>view.page===3?'Uninstallation arguments':'Installation arguments'
function scanArgs(){
  if(view.page!==3)return draft().args[method()]||''
  const r=removal()
  return (r.choice===0?draft().removeArgs:r.args[r.choice])||''
}
const sameFile=()=>scanTarget()===currentProject.primary
const scanList=()=>scan.scanList(scanned(),view.page===3,sameFile())
const scanSeparate=()=>scan.scanSeparate(scanned()?.result?.type,view.page===3,sameFile())
const scanChecked=item=>scan.scanChecked(item,scanArgs())
const scanLocked=item=>scan.scanLocked(item,scanArgs())

export {scanTypes} from '../engine/installers/scan.js'
export {
  scanArgs, scanList, scanSeparate, scanChecked, wingetStates, wingetScopes, winget, wingetFound,
  scanStates, scanTarget, scanSource, scanned, scanKey, scanLocked
}
