// Read declared product information only. An installer's machine type and
// file version can describe its bootstrapper rather than the installed app.
// https://learn.microsoft.com/windows/win32/debug/pe-format
// https://learn.microsoft.com/windows/win32/menurc/vs-versioninfo
function peFile(read){
  const dos=read(0,64)
  if(dos.getUint16(0,true)!==0x5a4d)return null
  const pe=dos.getUint32(60,true),header=read(pe,24)
  if(header.getUint32(0,true)!==0x4550)return null
  const sections=header.getUint16(6,true),optional=header.getUint16(20,true)
  if(!sections||sections>96)return null
  const info=read(pe+24,optional+sections*40)
  const names=[]
  let end=0
  for(let p=optional;p<optional+sections*40;p+=40){
    names.push(new TextDecoder().decode(new Uint8Array(info.buffer,info.byteOffset+p,8)).replace(/\0+$/,''))
    end=Math.max(end,info.getUint32(p+16,true)+info.getUint32(p+20,true))
  }
  return {names,end,resource:(type,id)=>peResource(read,info,sections,optional,type,id)}
}
// The first name and language when id is null. Null when the file has no resources.
function peResource(read,info,sections,optional,type,id){
  const magic=info.getUint16(0,true),directory=magic===0x20b?112:96
  if(![0x10b,0x20b].includes(magic)||optional<directory+24||info.getUint32(directory-4,true)<3)return null
  const resource=info.getUint32(directory+16,true),size=info.getUint32(directory+20,true)
  if(!resource||!size)return null
  function at(rva,length){
    for(let i=0;i<sections;i++){
      const section=optional+i*40,delta=rva-info.getUint32(section+12,true)
      if(delta>=0&&delta+length<=info.getUint32(section+16,true))
        return read(info.getUint32(section+20,true)+delta,length)
    }
    throw Error()
  }
  function child(offset,id,folder){
    if(offset+16>size)throw Error()
    const node=at(resource+offset,16)
    const count=node.getUint16(12,true)+node.getUint16(14,true)
    if(!count||offset+16+count*8>size)throw Error()
    const entries=at(resource+offset+16,count*8)
    for(let i=0;i<count;i++){
      const target=entries.getUint32(i*8+4,true)
      if((id==null||entries.getUint32(i*8,true)===id)&&!!(target>>>31)===folder)return target&0x7fffffff
    }
    throw Error()
  }
  const leaf=child(child(child(0,type,true),id,true),null,false)
  if(leaf+16>size)return null
  const entry=at(resource+leaf,16),length=entry.getUint32(4,true)
  return !length||length>65536?null:at(entry.getUint32(0,true),length)
}
function exeMetadata(read){
  // RT_VERSION
  const data=peFile(read)?.resource(16,null)
  if(!data)return {}
  const length=data.byteLength
  const align=n=>(n+3)&~3
  const decode=new TextDecoder('utf-16le')
  const text=(a,b)=>decode.decode(new Uint8Array(data.buffer,data.byteOffset+a,b-a)).replace(/\0+$/,'').trim()
  function block(start,limit){
    const end=start+data.getUint16(start,true)
    if(end>limit||end<start+8)throw Error()
    let p=start+6
    while(p+2<=end&&data.getUint16(p,true))p+=2
    const value=align(p+2)
    const stop=value+data.getUint16(start+2,true)*(data.getUint16(start+4,true)===1?2:1)
    if(stop>end)throw Error()
    return {key:text(start+6,p),value,stop,end}
  }
  function* children(parent){
    for(let p=align(parent.stop);p+8<=parent.end;){
      const node=block(p,parent.end)
      yield node
      p=align(node.end)
    }
  }
  const root=block(0,length),result={}
  if(root.key!=='VS_VERSION_INFO')return {}
  const fields=new Map([['ProductName','Name'],['CompanyName','Publisher'],['ProductVersion','Version']])
  for(const group of children(root))if(group.key==='StringFileInfo'){
    for(const table of children(group))for(const item of children(table)){
      const key=fields.get(item.key),value=text(item.value,item.stop)
      if(key&&!result[key]&&value&&!/[\x00-\x1f]/.test(value)&&
         (key!=='Version'||/^\d+(?:\.\d+){0,3}$/.test(value)))result[key]=value
    }
  }
  if(!result.Version&&root.stop-root.value>=24&&data.getUint32(root.value,true)===0xfeef04bd){
    const version=[18,16,22,20].map(n=>data.getUint16(root.value+n,true))
    if(version.some(Boolean))result.Version=version.join('.')
  }
  return result
}

// Structure identifies the installer type. Marker text alone can belong to an installer bundled inside this one.
function installerType(pe,size,read){
  if(pe.names.includes('.wixburn'))return 'burn'
  if(size>=pe.end+28){
    // NSIS appends its header to the program: flags, 0xDEADBEEF, then NullsoftInst.
    const header=read(pe.end,20)
    if([0xdeadbeef,0x6c6c754e,0x74666f73,0x74736e49].every((n,i)=>header.getUint32(4+i*4,true)===n))return 'nullsoft'
  }
  try{
    // Inno Setup keeps its offset table in RT_RCDATA 11111.
    const table=pe.resource(10,11111)
    if(table?.getUint32(0,true)===0x506c4472&&table.getUint16(4,true)===0x5374)return 'inno'
  }catch{ /* The resource is absent. */ }
  return ''
}
const switchText=/(?<=^|[\s"'[|,(])(?:--?|\/)[a-z][a-z0-9]*(?:[-_][a-z0-9]+)*[=:]?(?=$|[\s"'\]|,)<%{])/gi
const setupWords=/silent|quiet|passive|unattend|(?:no|suppress|force|prompt)-?(?:restart|reboot)|all-?users|current-?user|per-?(?:user|machine)|install|[-_/](?:dir|log|lang|language|mode|eula|help)(?:[=:]|$)|accept|license|desktop|shortcut|auto-?(?:start|update)|no-?(?:launch|run|start)/i
// Switches stored as readable text, setup terms first. Compressed or computed switches stay hidden.
// shortcut: skips most switches under five letters, random bytes match them. Read usage text if /S or /q must show.
const switchCase=/^(?:--?|\/)(?:(?:[a-z\d]+|[A-Z\d]+|[a-z\d]*(?:[A-Z][a-z\d]+)+)(?:[-_]|[=:]?$))+$/
const likelySwitch=name=>setupWords.test(name)||switchCase.test(name)&&(name.length>5||name.startsWith('--'))
function exeScan(size,read){
  const pe=peFile(read)
  if(!pe)throw Error('Not a Windows program.')
  // UTF-16 text, or single-byte text between terminators. Two passes run faster than one combined pattern.
  const texts=[/(?:[\x20-\x7e]\0){4,}/g,/(?<=[\0\t\r\n])[\x20-\x7e]{4,}(?=[\0\t\r\n])/g]
  const block=8*1024*1024,overlap=1024,decoder=new TextDecoder('windows-1252'),found=new Map()
  for(let start=0;start<size;start+=block){
    const text=decoder.decode(read(start,block+overlap)),last=start+block+overlap>=size
    for(const m of texts.flatMap(re=>[...text.matchAll(re)].filter(m=>/[-/]/.test(m[0]))).sort((a,b)=>a.index-b.index)){
      let run=m[0].replaceAll('\0','')
      // The neighbouring block holds the whole of a switch cut here.
      if(start&&m.index<2)run=run.replace(/^\S+/,'')
      if(!last&&m.index+m[0].length>text.length-2)run=run.replace(/\S+$/,'')
      for(const [name] of run.matchAll(switchText)){
        const key=name.toLowerCase()
        if(name.length>3&&name.length<41&&likelySwitch(name)&&!found.has(key))found.set(key,name)
      }
    }
  }
  const names=[...found.values()]
  return {type:installerType(pe,size,read),found:[...names.filter(x=>setupWords.test(x)),...names.filter(x=>!setupWords.test(x))].slice(0,500)}
}

function scriptMetadata(data){
  const text=new TextDecoder(data.getUint16(0,true)===0xfeff?'utf-16le':'utf-8').decode(data)
  const header=text.match(/<#PSScriptInfo\b([\s\S]*?)#>/i)?.[1]||''
  const Version=header.match(/^\s*\.VERSION\s+(\d+(?:\.\d+){0,3})\s*$/im)?.[1]
  const Publisher=header.match(/^\s*\.COMPANYNAME[ \t]+([^\r\n]+)/im)?.[1].trim()
  return {...(Version&&{Version}),...(Publisher&&{Publisher})}
}

self.onmessage=async ({data:{file,type,scan}})=>{
  try{
    if(type==='hash'){
      const hash=await crypto.subtle.digest('SHA-256',await file.arrayBuffer())
      const digest=Array.from(new Uint8Array(hash),n=>n.toString(16).padStart(2,'0')).join('')
      return self.postMessage({digest})
    }
    const reader=new FileReaderSync()
    const slice=(start,length)=>new DataView(reader.readAsArrayBuffer(file.slice(start,start+length)))
    if(type==='exe'){
      if(scan)return self.postMessage(exeScan(file.size,slice))
      const Installer=installerType(peFile(slice),file.size,slice)
      let info={}
      try{info=exeMetadata(slice)}catch{ /* The version resource is missing or packed. */ }
      return self.postMessage({...info,...(Installer&&{Installer})})
    }
    if(type==='ps1')return self.postMessage(scriptMetadata(slice(0,65536)))
    const pages=new Map(),pageSize=65536
    const result=msiMetadata(file.size,(offset,length)=>{
      const base=offset-offset%pageSize
      if(!pages.has(base)){
        if(pages.size>=512)throw Error('Metadata too large.')
        pages.set(base,slice(base,pageSize).buffer)
      }
      return new DataView(pages.get(base),offset-base,length)
    },scan)
    self.postMessage(result)
  }catch{
    self.postMessage({})
  }
}
