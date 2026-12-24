import {
  wingetRows, wingetCandidates, wingetManifestUrl, wingetManifest, wingetChoice
} from '../engine/installers/winget.js'

// Suggest silent arguments from winget-pkgs. Manifests hold install switches only.
// winget removes EXE apps with the uninstaller they register in Windows.
// shortcut: package names come from a community index, publish an EZADT index if it stops updating.
const wingetIndexUrl='https://raw.githubusercontent.com/svrooij/winget-pkgs-index/main/index.v2.csv'
let wingetIndex
async function wingetRead(url,optional){
  const response=await fetch(url,{credentials:'omit',referrerPolicy:'no-referrer'})
  if(response.ok)return response.text()
  if(optional&&response.status===404)return null
  throw Error()
}
function wingetMatches(file,app){
  wingetIndex??=wingetRead(wingetIndexUrl).then(wingetRows)
  wingetIndex.catch(()=>wingetIndex=null)
  return wingetIndex.then(rows=>wingetCandidates(rows,{name:app.name,publisher:app.publisher,file}))
}
async function wingetResult(row,file,picked,app){
  let text
  for(const version of new Set([app.version||row.version,row.version]))if(text=await wingetRead(wingetManifestUrl(row.id,version),true))break
  const result={id:row.id,...(text?wingetChoice(wingetManifest(text),{file,arch:app.arch,system:app.system}):{version:row.version,args:'',match:'name',name:'',publisher:''})}
  return {...result,sure:picked||row.sure||result.match==='file'}
}

export { wingetMatches, wingetResult }
