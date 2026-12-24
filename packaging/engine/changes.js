import { numericVersion, versionGreater, methods } from './options.js'

function changeRules(input, identity, windowsInstaller, removalRules, detectionRules){
  const {values, files}=input
  const {
    draft, method, removal, patched, meta, installedMetadata, detectionVersion, installedName,
    installedPublisher, productCode
  }=identity
  const {transformIndex}=windowsInstaller
  const {removalTemplate}=removalRules
  const {detectionOptions}=detectionRules

  const titles = ['Source files','Package information','Installation','Uninstallation','Detection','User experience']
  function defaultPackageName(){
    if(!values.Name.trim())return ''
    return (values.Name+' '+values.Version).trim().replace(/\s+/g,'_')+(values.Architecture==='Architecture independent'?'':'_'+values.Architecture)
  }
  function packageName(){return input.customPackageName||defaultPackageName()}

  function packageFields(){
    const d=draft(),r=removal()
    return {...values,'Target file':files[input.primary],'Package name':packageName(),
      'MSI product code':productCode(),'MSI upgrade code':meta().UpgradeCode||'',
      'Detection version':detectionVersion(),'Installed publisher':installedPublisher(),
      Transform:files[transformIndex()],'MSI patch':files[d.patch],Uninstaller:files[r.files[r.choice]]}
  }

  function upgradeWarnings(){
    const {upgrade}=input
    if(!upgrade)return []
    const prev=upgrade.metadata,now=meta(),d=draft(),warnings=[]
    const warn=(step,key,message)=>warnings.push({step,key,message})
    const changed=upgrade.replaced.has(input.primary),msi=changed&&method()==='msi'
    const rule=values['Detection method']
    if(msi&&prev.UpgradeCode&&prev.UpgradeCode.toLowerCase()!==now.UpgradeCode?.toLowerCase())
      warn(4,'MSI upgrade code','The upgrade code changed. Check that both installers belong to the same app.')
    if(msi&&prev.Architecture&&now.Architecture&&prev.Architecture!==now.Architecture)
      warn(1,'Architecture','The MSI architecture changed. Check the target devices.')
    const oldVersion=prev.Version||upgrade.before.Version
    if(changed&&now.Version&&numericVersion(oldVersion)&&numericVersion(now.Version)&&versionGreater(oldVersion,now.Version))
      warn(1,'Version','The new file has an older version. Check that you selected the intended release.')
    if(changed&&now.Version&&values.Version!==now.Version)
      warn(1,'Version','The file reports version '+now.Version+'. Check the saved app version.')
    if(changed&&!msi&&!now.Version&&values.Version===upgrade.before.Version)
      warn(1,'Version','The file has no readable version. Check the saved app version.')
    if(msi&&(!now.Version||!now.ProductCode||!now.Architecture))
      warn(1,'Target file','Some MSI details are missing. Check the version, architecture and product code.')
    if(method()==='msi'&&d.transform!=null&&(changed||upgrade.replaced.has(d.transform)))
      warn(2,'Transform','Check that the transform works with this MSI.')
    if(patched()&&(changed||upgrade.replaced.has(d.patch)))
      warn(2,'Patched version','Check the product code and installed version for this patch.')
    if(msi&&d.product&&d.product!==now.ProductCode)warn(3,'MSI product code','Check the saved uninstall code against the new MSI.')
    if(msi&&rule===methods[6]&&values['Product code']!==now.ProductCode)
      warn(4,'Product code','Check the saved detection code against the new MSI.')
    if(changed&&values['Detection version']!=null&&detectionVersion()!==(installedMetadata().Version||values.Version)&&![methods[3],methods[4],methods[5]].includes(rule)&&!detectionOptions().anyVersion)
      warn(4,'Detection version','Check the saved detection version against the new file.')
    if(changed&&now.Publisher&&values.Publisher!==now.Publisher)warn(1,'Publisher','The file lists '+now.Publisher+' as its publisher. Check the saved publisher.')
    if(changed&&now.Publisher&&[methods[0],methods[1],methods[7]].includes(rule)&&values['Installed publisher']!=null&&installedPublisher()!==now.Publisher)
      warn(4,'Installed publisher','Check the saved publisher against the new file.')
    if(changed&&now.Name&&[methods[0],methods[1]].includes(rule)&&d.displayEdited&&installedName()!==now.Name)
      warn(4,'Display name','Check the saved display name against the new file.')
    if(rule===methods[4])warn(4,'Custom script','Check the detection script for old paths, versions and product codes.')
    const stale=[...upgrade.replaced].filter(([i,path])=>path!==files[i]).map(([,path])=>path.split('\\').pop())
    if(changed&&oldVersion&&oldVersion!==values.Version)stale.push(oldVersion)
    if(msi&&prev.ProductCode&&prev.ProductCode!==now.ProductCode)stale.push(prev.ProductCode)
    const references=s=>s&&stale.some(token=>s.toLowerCase().includes(token.toLowerCase()))
    for(const step of [2,3]){
      const commands=step===2?[d.custom,d.args[d.method]]:[removalTemplate(),d.removeArgs,...Object.values(removal().args)]
      for(const stage of d.stages.slice(step===2?0:2,step===2?2:4))for(const a of stage.items)commands.push(a.command,a.path,a.target,a.data)
      if(commands.some(references))warn(step,'','Check '+titles[step].toLowerCase()+' actions for references to the previous file.')
    }
    if(rule===methods[3]&&references(values['File or folder path']))warn(4,'File or folder path','Update the path if the installed filename changed.')
    if(rule===methods[2]&&references(values['File path']))warn(4,'File path','Update the path if the installed filename changed.')
    if(removal().choice===5&&references(removal().path))warn(3,'File to remove','Check the filename in the removal path.')
    return warnings
  }

  return {defaultPackageName, packageName, packageFields, upgradeWarnings}
}

export { changeRules }
