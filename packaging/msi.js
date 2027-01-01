// Read only the MSI database streams needed for Package information. The worker
// reads aligned blocks on demand so an embedded installer cabinet stays on disk.
function msiMetadata(size,read,scan){
  const check=ok=>{if(!ok)throw Error('Invalid or unsupported MSI metadata.')}
  const u16=(b,p)=>b.getUint16(p,true)
  const u32=(b,p)=>b.getUint32(p,true)
  const header=read(0,512)
  check(u32(header,0)===0xe011cfd0&&u32(header,4)===0xe11ab1a1)
  const sectorSize=2**u16(header,30)
  check([512,4096].includes(sectorSize)&&u16(header,32)===6&&u32(header,56)===4096)
  const count=Math.floor(size/sectorSize)-1
  const sector=id=>{
    check(id<count)
    return read((id+1)*sectorSize,sectorSize)
  }

  // Compound File Binary (MS-CFB). The header holds the first 109 FAT sector
  // numbers. Larger databases continue that list in DIFAT sectors.
  const fat=[],fatCount=u32(header,44),perSector=sectorSize/4
  check(fatCount>0&&fatCount<=Math.ceil(count/perSector)+1)
  let block=header,next=u32(header,68)
  for(let i=0;fat.length<fatCount;i++){
    if(i){
      check(i<=u32(header,72))
      block=sector(next)
      next=u32(block,sectorSize-4)
    }
    for(let p=i?0:76;p<(i?sectorSize-4:512)&&fat.length<fatCount;p+=4)fat.push(sector(u32(block,p)))
  }
  const end=0xfffffffe
  function chain(first,limit,link=id=>u32(fat[Math.floor(id/perSector)],4*(id%perSector))){
    const ids=[]
    for(let id=first;id!==end;id=link(id)){
      check(ids.length<limit)
      ids.push(id)
    }
    return ids
  }
  const directory=chain(u32(header,48),Math.min(count,4096))
  function entry(id){
    check(id<directory.length*sectorSize/128)
    const offset=id*128
    const b=sector(directory[Math.floor(offset/sectorSize)]),p=offset%sectorSize
    const length=u16(b,p+64)
    check(length>=2&&length<=64&&length%2===0)
    let name=''
    for(let j=0;j<length-2;j+=2)name+=String.fromCharCode(u16(b,p+j))
    return {name,type:b.getUint8(p+66),left:u32(b,p+68),right:u32(b,p+72),child:u32(b,p+76),
      first:u32(b,p+116),size:u32(b,p+120)}
  }
  // Only visit the root's sibling tree. Nested transforms have their own tables.
  const root=entry(0),streams=new Map(),pending=[root.child],seen=new Set()
  check(root.type===5)
  while(pending.length){
    const id=pending.pop()
    if(id===0xffffffff)continue
    check(!seen.has(id)&&seen.size<65536)
    seen.add(id)
    const item=entry(id)
    pending.push(item.left,item.right)
    if(item.type===2)streams.set(item.name,item)
  }
  const miniFat=chain(u32(header,60),Math.min(count,u32(header,64)))
  const miniStream=chain(root.first,Math.min(count,Math.ceil(root.size/sectorSize)))
  function stream(name,limit){
    const item=streams.get(name)
    check(item&&item.size>0&&item.size<=limit)
    const mini=item.size<4096,step=mini?64:sectorSize
    const link=id=>u32(sector(miniFat[Math.floor(id/perSector)]),4*(id%perSector))
    const ids=chain(item.first,Math.ceil(item.size/step),mini?link:undefined)
    check(ids.length===Math.ceil(item.size/step))
    const bytes=new Uint8Array(item.size)
    ids.forEach((id,i)=>{
      const b=mini?sector(miniStream[Math.floor(id*64/sectorSize)]):sector(id)
      const start=b.byteOffset+(mini?id*64%sectorSize:0)
      bytes.set(new Uint8Array(b.buffer,start,Math.min(step,item.size-i*step)),i*step)
    })
    return new DataView(bytes.buffer)
  }

  // Windows Installer packs two characters into each directory code unit.
  const table=name=>{
    const alphabet='0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz._'
    let key='\u4840'
    for(let i=0;i<name.length;i+=2){
      const high=i+1<name.length?alphabet.indexOf(name[i+1]):64
      key+=String.fromCharCode(0x3800+high*64+alphabet.indexOf(name[i]))
    }
    return key
  }
  const pool=stream(table('_StringPool'),4*1024*1024)
  const data=stream(table('_StringData'),16*1024*1024)
  const props=stream(table('Property'),512*1024)
  const codepage=u32(pool,0)&0x7fffffff
  const encoding=({0:'windows-1252',65001:'utf-8',932:'shift_jis',936:'gbk',949:'euc-kr',950:'big5',874:'windows-874'})[codepage]||'windows-'+codepage
  const decoder=new TextDecoder(encoding,{fatal:true})
  const width=u32(pool,0)>>>31?3:2
  const rows=props.byteLength/(2*width)
  check(Number.isInteger(rows)&&pool.byteLength%4===0)
  // The first column contains property names, the second contains values.
  const offsets=new Uint32Array(pool.byteLength/4+1)
  let index=1,offset=0
  for(let p=4;p<pool.byteLength;p+=4){
    let length=u16(pool,p)
    if(!length&&u16(pool,p+2))length=u32(pool,p+=4)
    offset+=length
    check(offset<=data.byteLength)
    offsets[++index]=offset
  }
  function text(view,p){
    const id=u16(view,p)+(width===3?view.getUint8(p+2)*65536:0)
    check(id<index)
    const length=offsets[id+1]-offsets[id]
    if(length>2048)return ''
    return decoder.decode(new Uint8Array(data.buffer,offsets[id],length)).trim()
  }
  const cell=n=>text(props,n*width)
  if(scan)return msiChoices()
  const fields=new Map([['ProductName','Name'],['Manufacturer','Publisher'],['ProductVersion','Version'],
    ['ProductCode','ProductCode'],['UpgradeCode','UpgradeCode']])
  const result={}
  for(let i=0;i<rows;i++){
    const key=fields.get(cell(i))
    if(!key)continue
    const value=cell(rows+i)
    if(value&&!/[\x00-\x1f]/.test(value))result[key]=value
  }
  // SummaryInformation property 7 (PID_TEMPLATE) is independent of the MSI
  // string pool. Ignore a missing or malformed summary without losing properties.
  if(streams.has('\u0005SummaryInformation')){
    try{
      const summary=stream('\u0005SummaryInformation',1024*1024)
      const section=u32(summary,44),count=u32(summary,section+4)
      check(u16(summary,0)===0xfffe&&count<=256)
      for(let i=0;i<count;i++){
        const entry=section+8+i*8
        if(u32(summary,entry)!==7)continue
        const offset=section+u32(summary,entry+4),type=u32(summary,offset)
        const size=u32(summary,offset+4)*(type===31?2:1)
        check((type===30||type===31)&&size>0&&size<=512)
        const bytes=new Uint8Array(summary.buffer,summary.byteOffset+offset+8,size)
        const platform=new TextDecoder(type===31?'utf-16le':'windows-1252').decode(bytes).split(/[;\0]/)[0].trim().toLowerCase()
        const arch=new Map([['intel','x86'],['','x86'],['x64','x64'],['arm64','ARM64']]).get(platform)
        if(arch)result.Architecture=arch
        break
      }
    }catch{ /* Unsupported platform metadata. The user can still set Architecture. */ }
  }
  return result

  // Features and the properties a command line can set. Tables store one column after another.
  function msiChoices(){
    function choices(name,row,record){
      if(!streams.get(table(name))?.size)return []
      const view=stream(table(name),4*1024*1024),count=view.byteLength/row
      check(Number.isInteger(count))
      return Array.from({length:count},(_,i)=>record(view,(offset,step=width)=>offset*count+i*step))
    }
    const values=new Map(Array.from({length:rows},(_,i)=>[cell(i),cell(rows+i)]))
    const level=Number(values.get('INSTALLLEVEL'))||1
    const features=choices('Feature',5*width+6,(view,at)=>{
      const n=u16(view,at(4*width+2,2))-0x8000
      return {name:text(view,at(0)),title:text(view,at(2*width)),on:n>0&&n<=level}
    })
    // Windows Installer sets these itself when it finds a related product.
    const skip=new Set([...choices('Upgrade',6*width+4,(view,at)=>text(view,at(5*width+4))),...features.map(x=>x.name),
      'ADDLOCAL','REMOVE','REBOOT','REBOOTPROMPT','PATCH','TRANSFORMS','TRANSFORMSSECURE','UILEVEL','TARGETDIR','SOURCEDIR'])
    const names=new Set([...values.keys(),...(values.get('SecureCustomProperties')||'').split(';'),
      ...choices('Directory',3*width,(view,at)=>text(view,at(0)))])
    // A value with [brackets] is resolved during setup and cannot be passed on the command line.
    const properties=[...names].filter(x=>/^[A-Z][A-Z0-9_.]*$/.test(x)&&!skip.has(x)&&!/^(?:AI_|ARP|MSI|WIX)/.test(x))
      .map(name=>({name,value:/[[\x00-\x1f]/.test(values.get(name)||'')?'':values.get(name)||''}))
    return {features,properties}
  }
}
