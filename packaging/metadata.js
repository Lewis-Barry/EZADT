// Read declared product information only. An installer's machine type and
// file version can describe its bootstrapper rather than the installed app.
// https://learn.microsoft.com/windows/win32/debug/pe-format
// https://learn.microsoft.com/windows/win32/menurc/vs-versioninfo
function exeMetadata(read){
  const dos=read(0,64)
  if(dos.getUint16(0,true)!==0x5a4d)return {}
  const pe=dos.getUint32(60,true),header=read(pe,24)
  if(header.getUint32(0,true)!==0x4550)return {}
  const sections=header.getUint16(6,true),optional=header.getUint16(20,true)
  if(!sections||sections>96)return {}
  const info=read(pe+24,optional+sections*40)
  const magic=info.getUint16(0,true),directory=magic===0x20b?112:96
  if(![0x10b,0x20b].includes(magic)||optional<directory+24||info.getUint32(directory-4,true)<3)return {}
  const resource=info.getUint32(directory+16,true),size=info.getUint32(directory+20,true)
  if(!resource||!size)return {}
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
  // RT_VERSION, first name, first language.
  const leaf=child(child(child(0,16,true),null,true),null,false)
  if(leaf+16>size)return {}
  const entry=at(resource+leaf,16),length=entry.getUint32(4,true)
  if(!length||length>65536)return {}
  const data=at(entry.getUint32(0,true),length)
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

function scriptMetadata(data){
  const text=new TextDecoder(data.getUint16(0,true)===0xfeff?'utf-16le':'utf-8').decode(data)
  const header=text.match(/<#PSScriptInfo\b([\s\S]*?)#>/i)?.[1]||''
  const Version=header.match(/^\s*\.VERSION\s+(\d+(?:\.\d+){0,3})\s*$/im)?.[1]
  const Publisher=header.match(/^\s*\.COMPANYNAME[ \t]+([^\r\n]+)/im)?.[1].trim()
  return {...(Version&&{Version}),...(Publisher&&{Publisher})}
}

self.onmessage=({data:{file,type}})=>{
  try{
    const reader=new FileReaderSync()
    const slice=(start,length)=>new DataView(reader.readAsArrayBuffer(file.slice(start,start+length)))
    if(type==='exe')return self.postMessage(exeMetadata(slice))
    if(type==='ps1')return self.postMessage(scriptMetadata(slice(0,65536)))
    const pages=new Map(),pageSize=65536
    const result=msiMetadata(file.size,(offset,length)=>{
      const base=offset-offset%pageSize
      if(!pages.has(base)){
        if(pages.size>=512)throw Error('Metadata too large.')
        pages.set(base,slice(base,pageSize).buffer)
      }
      return new DataView(pages.get(base),offset-base,length)
    })
    self.postMessage(result)
  }catch{
    self.postMessage({})
  }
}
