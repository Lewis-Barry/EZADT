// The toolkit launcher is a real PE file. Each case changes only the bytes that identify an installer type.
export function exeFixture(launcher,type,extra=''){
  const exe=Buffer.from(launcher)
  const pe=exe.readUInt32LE(60),sections=pe+24+exe.readUInt16LE(pe+20)
  const list=Array.from({length:exe.readUInt16LE(pe+6)},(_,i)=>sections+i*40)
  if(type==='burn')exe.write('.wixburn',list.at(-1),'latin1')
  if(type==='inno'){
    const s=list.find(p=>exe.toString('latin1',p,p+5)==='.rsrc'),rva=exe.readUInt32LE(s+12),start=exe.readUInt32LE(s+20)
    const entry=(node,id)=>{
      for(let i=0;i<exe.readUInt16LE(node+12)+exe.readUInt16LE(node+14);i++)if(id==null||exe.readUInt32LE(node+16+i*8)===id)return node+16+i*8
    }
    const child=p=>start+(exe.readUInt32LE(p+4)&0x7fffffff)
    const kind=entry(start,16),name=entry(child(kind)),data=child(entry(child(name)))
    exe.writeUInt32LE(10,kind)
    exe.writeUInt32LE(11111,name)
    exe.write('rDlPtS',exe.readUInt32LE(data)-rva+start,'latin1')
  }
  const end=Math.max(...list.map(p=>exe.readUInt32LE(p+16)+exe.readUInt32LE(p+20)))
  const overlay=Buffer.alloc(type==='nullsoft'?28:0)
  if(overlay.length){
    overlay.writeUInt32LE(0xdeadbeef,4)
    overlay.write('NullsoftInst',8,'latin1')
  }
  return Buffer.concat([exe.subarray(0,end),overlay,Buffer.from(extra,'latin1')])
}
