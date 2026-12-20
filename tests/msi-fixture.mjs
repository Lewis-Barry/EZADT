// Tiny compound document containing only the three database streams the wizard
// reads. Names are fixed MSI code units, independent of the reader's encoder.
export function msiFixture({wide=false,publisher='Éditeur',regular=false}={}){
  const sector=512,end=0xfffffffe,free=0xffffffff
  const bytes=Buffer.alloc(sector*(regular?13:5))
  const block=i=>bytes.subarray((i+1)*sector,(i+2)*sector)
  const header=block(-1),fat=block(0),directory=block(1),miniFat=block(2),mini=block(3)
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
  function entry(i,name,first,size){
    const p=i*128
    directory.write(name,p,'utf16le')
    directory.writeUInt16LE(2*(name.length+1),p+64)
    directory[p+66]=i?2:5
    directory[p+67]=1
    directory.writeUInt32LE(free,p+68)
    directory.writeUInt32LE(i&&i<3?i+1:free,p+72)
    directory.writeUInt32LE(i?free:1,p+76)
    directory.writeUInt32LE(first,p+116)
    directory.writeUInt32LE(size,p+120)
  }
  entry(0,'Root Entry',3,192)
  const strings=['Manufacturer','ProductName','ProductVersion',publisher,'Editor','2.1']
  const data=regular?bytes.subarray(5*sector):mini.subarray(128)
  if(regular){
    for(let i=4;i<=11;i++)fat.writeUInt32LE(i===11?end:i+1,4*i)
    strings.push('x'.repeat(4096-Buffer.byteLength(strings.join(''))))
  }
  const width=wide?3:2
  for(let i=0;i<6;i++)mini.writeUIntLE(i+1,i*width,width)
  mini.writeUInt32LE(65001+(wide?0x80000000:0),64)
  let size=0
  for(const [i,text] of strings.entries()){
    const length=data.write(text,size)
    mini.writeUInt16LE(length,68+i*4)
    mini.writeUInt16LE(length?1:0,70+i*4)
    size+=length
  }
  entry(1,'\u4840\u4559\u44f2\u4568\u4737',0,6*width)
  entry(2,'\u4840\u3f3f\u4577\u446c\u3e6a\u44b2\u482f',1,4+4*strings.length)
  entry(3,'\u4840\u3f3f\u4577\u446c\u3b6a\u45e4\u4824',regular?4:2,size)
  return bytes
}
