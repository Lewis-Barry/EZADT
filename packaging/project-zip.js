// Both archives are produced locally by fflate (single disk, ZIP32, no comment).
// Reuse the compressed payload and join the two directories for the source download.
const projectFile='ezadt.json'
const projectLimit=16*1024*1024
function sourceArchive(buffer,project){
  const json=new TextEncoder().encode(JSON.stringify(project))
  if(json.length>projectLimit)throw Error('The project settings exceed 16 MiB. Reduce the image sizes or shorten the scripts.')
  const extra=fflate.zipSync({[projectFile]:json})
  const payload=new Uint8Array(buffer)
  const end=new DataView(buffer,buffer.byteLength-22)
  const footer=new DataView(extra.buffer,extra.length-22)
  const start=end.getUint32(16,true),offset=footer.getUint32(16,true)
  const count=end.getUint16(10,true)+1
  if(start+offset>=0xffffffff)throw Error('The source ZIP is too large. Remove unused files and try again.')
  new DataView(extra.buffer).setUint32(offset+42,start,true)
  footer.setUint16(8,count,true)
  footer.setUint16(10,count,true)
  footer.setUint32(12,end.getUint32(12,true)+footer.getUint32(12,true),true)
  footer.setUint32(16,start+offset,true)
  return new Blob([payload.subarray(0,start),extra.subarray(0,offset),payload.subarray(start,-22),extra.subarray(offset)],{type:'application/zip'})
}

function crc32(bytes){
  const table=new Uint32Array(256)
  for(let i=0;i<256;i++){
    let n=i
    for(let bit=0;bit<8;bit++)n=(n>>>1)^((n&1)?0xedb88320:0)
    table[i]=n
  }
  let crc=-1
  for(let i=0;i<bytes.length;i++)crc=(crc>>>8)^table[(crc^bytes[i])&255]
  return ~crc>>>0
}

// Only restore original source files and settings. Never trust an imported toolkit.
async function readArchive(file){
  const limit=2**31-1
  const tooLarge={error:'The project exceeds 2 GiB. Extract the Files folder and add it to a new package.'}
  if(file.size>limit)return tooLarge
  const bytes=new Uint8Array(await file.arrayBuffer())
  // Read only the names first. An ordinary ZIP can have a comment or any number of entries.
  const names=new Set()
  fflate.unzipSync(bytes,{filter:({name})=>{names.add(name)}})
  if(!names.has(FRONTEND)&&!names.has(projectFile))return {ordinary:true}
  const directory=new DataView(bytes.buffer)
  let cursor=directory.getUint32(bytes.length-6,true),total=0,count=0
  const wanted=new Map()
  const contents=fflate.unzipSync(bytes,{filter:entry=>{
    const {name,originalSize:size}=entry
    if(++count>MAX_FILES+257||directory.getUint32(cursor,true)!==0x02014b50)throw Error()
    const crc=directory.getUint32(cursor+16,true)
    cursor+=46+directory.getUint16(cursor+28,true)+directory.getUint16(cursor+30,true)+directory.getUint16(cursor+32,true)
    if(name!==projectFile&&(!name.startsWith('Files/')||name.endsWith('/')))return false
    total+=size
    if(total>limit)return false
    if(wanted.has(name)||name===projectFile&&size>projectLimit)throw Error()
    wanted.set(name,{size,crc})
    return true
  }})
  if(total>limit)return tooLarge
  const items=[]
  let project
  for(const [name,{size,crc}] of wanted){
    const data=contents[name]
    if(data.length!==size||crc32(data)!==crc)throw Error()
    if(name===projectFile)project=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(data))
    else items.push({path:name.slice(6),file:new Blob([data])})
  }
  checkFiles(items)
  return {items,project}
}
