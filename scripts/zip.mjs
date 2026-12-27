// Minimal reader for local ZIP archives (stored/deflate, ZIP64), without dependency.
import {open} from 'node:fs/promises';
import {createReadStream} from 'node:fs';
import {createInflateRaw} from 'node:zlib';

export async function openZip(path){
  const file=await open(path);
  try{
    const {size}=await file.stat(),tail=Buffer.alloc(Math.min(size,65557+20));
    await file.read(tail,0,tail.length,size-tail.length);
    const end=tail.lastIndexOf(Buffer.from([0x50,0x4b,5,6]));
    if(end<0)throw Error('Not a ZIP archive: '+path);
    let count=tail.readUInt16LE(end+10),length=tail.readUInt32LE(end+12),start=tail.readUInt32LE(end+16);
    if(start===0xffffffff||count===0xffff||length===0xffffffff){
      const record=Buffer.alloc(56);
      await file.read(record,0,56,Number(tail.readBigUInt64LE(end-20+8)));
      if(record.readUInt32LE(0)!==0x06064b50)throw Error('Invalid ZIP64 archive');
      count=Number(record.readBigUInt64LE(32));length=Number(record.readBigUInt64LE(40));start=Number(record.readBigUInt64LE(48));
    }
    const central=Buffer.alloc(length);
    await file.read(central,0,length,start);
    const entries=new Map();
    for(let p=0;count--;){
      if(central.readUInt32LE(p)!==0x02014b50)throw Error('Invalid ZIP directory');
      const method=central.readUInt16LE(p+10),nameLength=central.readUInt16LE(p+28),extraLength=central.readUInt16LE(p+30);
      let packed=central.readUInt32LE(p+20),plain=central.readUInt32LE(p+24),offset=central.readUInt32LE(p+42);
      const name=central.toString('utf8',p+46,p+46+nameLength),extra=central.subarray(p+46+nameLength,p+46+nameLength+extraLength);
      for(let q=0;q+4<=extra.length;q+=4+extra.readUInt16LE(q+2))if(extra.readUInt16LE(q)===1){
        let r=q+4;
        const wide=()=>{const value=Number(extra.readBigUInt64LE(r));r+=8;return value;};
        if(plain===0xffffffff)plain=wide();
        if(packed===0xffffffff)packed=wide();
        if(offset===0xffffffff)offset=wide();
      }
      const local=Buffer.alloc(30);
      await file.read(local,0,30,offset);
      const from=offset+30+local.readUInt16LE(26)+local.readUInt16LE(28);
      entries.set(name,{method,packed,plain,from});
      p+=46+nameLength+extraLength+central.readUInt16LE(p+32);
    }
    return {
      entries,
      stream(name){
        const entry=entries.get(name)??entries.get([...entries.keys()].find(path=>path.endsWith('/'+name)));
        if(!entry)return null;
        if(entry.method!==0&&entry.method!==8)throw Error('Unsupported ZIP method');
        const raw=createReadStream(path,{start:entry.from,end:entry.from+entry.packed-1,highWaterMark:1<<20});
        if(entry.method===0)return raw;
        const inflate=createInflateRaw({chunkSize:1<<18});
        raw.on('error',error=>inflate.destroy(error));
        return raw.pipe(inflate);
      }
    };
  }finally{await file.close();}
}
