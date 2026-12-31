// Minimal reader for local ZIP archives (stored/deflate, ZIP64), without dependency.
import {open} from 'node:fs/promises';
import {createReadStream} from 'node:fs';
import {pipeline,Readable,Transform} from 'node:stream';
import {crc32,createInflateRaw} from 'node:zlib';

export async function openZip(path){
  const file=await open(path);
  try{
    const {size}=await file.stat(),tail=Buffer.alloc(Math.min(size,65557+20));
    await file.read(tail,0,tail.length,size-tail.length);
    const end=tail.lastIndexOf(Buffer.from([0x50,0x4b,5,6]));
    if(end<0||end+22>tail.length)throw Error('Not a ZIP archive: '+path);
    let count=tail.readUInt16LE(end+10),length=tail.readUInt32LE(end+12),start=tail.readUInt32LE(end+16);
    if(start===0xffffffff||count===0xffff||length===0xffffffff){
      if(end<20||tail.readUInt32LE(end-20)!==0x07064b50||tail.readBigUInt64LE(end-12)>BigInt(size-56))throw Error('Invalid ZIP64 locator');
      const record=Buffer.alloc(56);
      await file.read(record,0,56,Number(tail.readBigUInt64LE(end-20+8)));
      if(record.readUInt32LE(0)!==0x06064b50)throw Error('Invalid ZIP64 archive');
      count=Number(record.readBigUInt64LE(32));length=Number(record.readBigUInt64LE(40));start=Number(record.readBigUInt64LE(48));
    }
    // Check the directory before allocating from ZIP64 fields.
    if(length>64*1024**2||count>200000||count*46>length||start+length>size-tail.length+end)throw Error('Invalid ZIP bounds');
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
      if(p+46+nameLength+extraLength+central.readUInt16LE(p+32)>length||offset+30>start||entries.has(name))throw Error('Invalid ZIP entry');
      const local=Buffer.alloc(30);
      await file.read(local,0,30,offset);
      if(local.readUInt32LE(0)!==0x04034b50||local.readUInt16LE(8)!==method||local.readUInt16LE(6)&1)throw Error('Invalid ZIP header');
      const from=offset+30+local.readUInt16LE(26)+local.readUInt16LE(28);
      if(from+packed>start)throw Error('Invalid ZIP range');
      entries.set(name,{method,packed,plain,from,crc:central.readUInt32LE(p+16)});
      p+=46+nameLength+extraLength+central.readUInt16LE(p+32);
    }
    return {
      entries,
      stream(name,limit=8*1024**3){
        const entry=entries.get(name)??entries.get([...entries.keys()].find(path=>path.endsWith('/'+name)));
        if(!entry)return null;
        if(entry.method!==0&&entry.method!==8)throw Error('Unsupported ZIP method');
        if(entry.plain>limit)throw Error('ZIP entry too large');
        const raw=!entry.packed?Readable.from([]):createReadStream(path,{start:entry.from,end:entry.from+entry.packed-1,highWaterMark:1<<20});
        // Check actual output as it arrives, including stored entries.
        let size=0,crc=0;
        const checked=new Transform({
          transform(chunk,encoding,done){
            size+=chunk.length;
            if(size>entry.plain)return done(Error('ZIP size exceeded'));
            crc=crc32(chunk,crc);done(null,chunk);
          },
          flush(done){done(size===entry.plain&&crc===entry.crc?null:Error('Corrupt ZIP entry'));}
        });
        pipeline(raw,...(entry.method===8?[createInflateRaw({chunkSize:1<<18})]:[]),checked,()=>{});
        return checked;
      }
    };
  }finally{await file.close();}
}
