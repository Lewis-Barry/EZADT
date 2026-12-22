// Tiny compound document containing only the three database streams the wizard
// reads. Names are fixed MSI code units, independent of the reader's encoder.
export function msiFixture({wide=false,version='2.1',publisher='Éditeur',regular=false,identity=null}={}){
  const sector=512,end=0xfffffffe,free=0xffffffff
  const bytes=Buffer.alloc(sector*(regular?13:identity?6:5))
  const block=i=>bytes.subarray((i+1)*sector,(i+2)*sector)
  const header=block(-1),fat=block(0),miniFat=block(2),mini=block(3)
  header.write('d0cf11e0a1b11ae1',0,'hex')
  for(const [p,n] of [[24,62],[26,3],[28,65534],[30,9],[32,6]])header.writeUInt16LE(n,p)
  header.fill(255,76)
  for(const [p,n] of [[44,1],[48,1],[56,4096],[60,2],[64,1],[68,end],[76,0]])header.writeUInt32LE(n,p)
  fat.fill(255)
  miniFat.fill(255)
  fat.writeUInt32LE(0xfffffffd,0)
  for(let i=1;i<=3;i++){
    fat.writeUInt32LE(end,i*4)
    miniFat.writeUInt32LE(end,(i-1)*4)
  }
  if(identity){
    if(regular)throw Error('Use mini streams for the summary fixture')
    fat.writeUInt32LE(4,4)
    fat.writeUInt32LE(end,16)
    for(let i=2;i<8;i++)miniFat.writeUInt32LE([5,7].includes(i)?end:i+1,i*4)
    const summary=mini.subarray(384)
    summary.writeUInt16LE(0xfffe)
    summary.writeUInt32LE(1,24)
    summary.writeUInt32LE(48,44)
    summary.writeUInt32LE(80,48)
    summary.writeUInt32LE(1,52)
    summary.writeUInt32LE(7,56)
    summary.writeUInt32LE(16,60)
    summary.writeUInt32LE(30,64)
    const size=summary.write(identity.platform+';1033',72)
    summary.writeUInt32LE(size+1,68)
  }
  function entry(i,name,first,size){
    const directory=block(i===4?4:1)
    const p=i%4*128
    directory.write(name,p,'utf16le')
    directory.writeUInt16LE(2*(name.length+1),p+64)
    directory[p+66]=i?2:5
    directory[p+67]=1
    directory.writeUInt32LE(free,p+68)
    directory.writeUInt32LE(i&&i<(identity?4:3)?i+1:free,p+72)
    directory.writeUInt32LE(i?free:1,p+76)
    directory.writeUInt32LE(first,p+116)
    directory.writeUInt32LE(size,p+120)
  }
  entry(0,'Root Entry',3,identity?512:192)
  const strings=['Manufacturer','ProductName','ProductVersion',publisher,'Editor',version]
  if(identity){
    strings.splice(3,0,'ProductCode','UpgradeCode')
    strings.push(identity.product,identity.upgrade)
    entry(4,'\u0005SummaryInformation',6,128)
  }
  const data=regular?bytes.subarray(5*sector):mini.subarray(128)
  if(regular){
    for(let i=4;i<=11;i++)fat.writeUInt32LE(i===11?end:i+1,4*i)
    strings.push('x'.repeat(4096-Buffer.byteLength(strings.join(''))))
  }
  const width=wide?3:2
  const cells=identity?10:6
  for(let i=0;i<cells;i++)mini.writeUIntLE(i+1,i*width,width)
  mini.writeUInt32LE(65001+(wide?0x80000000:0),64)
  let size=0
  for(const [i,text] of strings.entries()){
    const length=data.write(text,size)
    mini.writeUInt16LE(length,68+i*4)
    mini.writeUInt16LE(length?1:0,70+i*4)
    size+=length
  }
  entry(1,'\u4840\u4559\u44f2\u4568\u4737',0,cells*width)
  entry(2,'\u4840\u3f3f\u4577\u446c\u3e6a\u44b2\u482f',1,4+4*strings.length)
  if(identity)miniFat.writeUInt32LE(end,4*(1+Math.ceil(size/64)))
  entry(3,'\u4840\u3f3f\u4577\u446c\u3b6a\u45e4\u4824',regular?4:2,size)
  return bytes
}

// A compound document holding any MSI tables. Each column lists its values. Numbers use two bytes, or four as BigInt.
export function msiTables(tables){
  const alphabet='0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz._',end=0xfffffffe
  const encode=name=>'\u4840'+(name.match(/..?/g).map(([a,b])=>
    String.fromCharCode(0x3800+(b?alphabet.indexOf(b):64)*64+alphabet.indexOf(a))).join(''))
  const strings=['']
  const cell=value=>{
    const b=Buffer.alloc(typeof value==='bigint'?4:2)
    if(typeof value==='bigint')b.writeUInt32LE(Number(value)+0x80000000)
    else if(typeof value==='number')b.writeUInt16LE(value+0x8000)
    else if(value){
      if(!strings.includes(value))strings.push(value)
      b.writeUInt16LE(strings.indexOf(value))
    }
    return b
  }
  const streams=Object.entries(tables).map(([name,columns])=>[encode(name),Buffer.concat(columns.flat().map(cell))])
  const pool=Buffer.alloc(strings.length*4)
  pool.writeUInt32LE(65001)
  strings.slice(1).forEach((s,i)=>{pool.writeUInt16LE(Buffer.byteLength(s),4+i*4);pool.writeUInt16LE(1,6+i*4)})
  streams.push([encode('_StringPool'),pool],[encode('_StringData'),Buffer.from(strings.join(''))])
  // Every stream sits in the mini stream. Sector 0 is the FAT, then the mini FAT, the directory and the mini stream.
  const minis=[],links=[],entries=[]
  for(const [name,data] of streams){
    const count=Math.ceil(data.length/64),first=links.length
    entries.push([name,2,first,data.length])
    for(let i=0;i<count;i++)links.push(i===count-1?end:first+i+1)
    minis.push(data,Buffer.alloc(count*64-data.length))
  }
  const mini=Buffer.concat(minis),sectors=n=>Math.ceil(n/512)
  const sizes=[1,sectors(links.length*4),sectors((entries.length+1)*128),sectors(mini.length)]
  const starts=sizes.map((_,i)=>sizes.slice(0,i).reduce((a,b)=>a+b,0)),total=starts[3]+sizes[3]
  const bytes=Buffer.alloc(512*(total+1)),at=i=>512*(starts[i]+1)
  bytes.write('d0cf11e0a1b11ae1',0,'hex')
  for(const [p,n] of [[24,62],[26,3],[28,65534],[30,9],[32,6]])bytes.writeUInt16LE(n,p)
  bytes.fill(255,76,1024)
  for(const [p,n] of [[44,1],[48,starts[2]],[56,4096],[60,starts[1]],[64,sizes[1]],[68,end],[72,0],[76,0]])bytes.writeUInt32LE(n,p)
  sizes.forEach((size,k)=>{for(let i=0;i<size;i++)bytes.writeUInt32LE(k?i===size-1?end:starts[k]+i+1:0xfffffffd,at(0)+4*(starts[k]+i))})
  links.forEach((n,i)=>bytes.writeUInt32LE(n,at(1)+i*4))
  ;[['Root Entry',5,starts[3],mini.length],...entries].forEach(([name,type,first,size],i)=>{
    const p=at(2)+i*128
    bytes.write(name,p,'utf16le')
    bytes.writeUInt16LE(2*(name.length+1),p+64)
    bytes[p+66]=type
    for(const [o,n] of [[68,0xffffffff],[72,i&&i<entries.length?i+1:0xffffffff],[76,i?0xffffffff:1],[116,first],[120,size]])bytes.writeUInt32LE(n,p+o)
  })
  mini.copy(bytes,at(3))
  return bytes
}
