import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {crc32,deflateRawSync} from 'node:zlib';
import {text} from 'node:stream/consumers';
import {openZip} from '../scripts/zip.mjs';
import {limitedJSON} from '../web/remote.js';
import {calendar} from '../web/journeys.js';
import {stopOf} from '../web/sectors.js';
import {stored} from '../web/dom.js';

test('JSON limit counts bytes across chunks without a content length',async()=>{
  const response=()=>new Response(new ReadableStream({start(c){
    for(const s of ['"','ab','"'])c.enqueue(new TextEncoder().encode(s));
    c.close();
  }}));
  assert.equal(await limitedJSON(response(),4),'ab');
  await assert.rejects(limitedJSON(response(),3),/too large/);
});
test('Oversized local values fall back before parsing',t=>{
  const old=Object.getOwnPropertyDescriptor(globalThis,'localStorage');
  t.after(()=>{if(old===undefined)delete globalThis.localStorage;else Object.defineProperty(globalThis,'localStorage',old);});
  Object.defineProperty(globalThis,'localStorage',{value:{getItem:()=>JSON.stringify('x'.repeat(524288))},configurable:true,writable:true});
  assert.equal(stored('saved',null),null);
});
test('Calendar keeps lone carriage returns inside the description',()=>{
  const file=calendar({id:'a',day:'2026-04-12',departure:3600,arrival:7200},{title:'A',place:'B',notes:'A\rB\r\nC\nD'});
  assert.ok(file.includes('DESCRIPTION:A\\nB\\nC\\nD\r\n'));
});
test('Sector references require an integer index and a short track',()=>{
  const train={day:'today',owner:11,number:2};
  const stop=(at,track)=>stopOf({day:train.day,sets:[[1,2,3]],trains:{'11:2':[4,track,at,'A']}},train,4);
  assert.ok(stop(0,'2'));
  assert.equal(stop([0],'2'),null);
  assert.equal(stop(0,'2'.repeat(100)),null);
});
test('ZIP checks directory bounds, decoded size and CRC',async t=>{
  const dir=await mkdtemp(join(tmpdir(),'railview-')),path=join(dir,'data.zip');
  t.after(()=>rm(dir,{recursive:true,force:true}));
  const data=Buffer.from('Bern'),packed=deflateRawSync(data),local=Buffer.alloc(31),central=Buffer.alloc(47),end=Buffer.alloc(22);
  local.writeUInt32LE(0x04034b50);central.writeUInt32LE(0x02014b50);end.writeUInt32LE(0x06054b50);
  for(const [header,i] of [[local,0],[central,2]]){
    header.writeUInt16LE(8,8+i);header.writeUInt32LE(crc32(data),14+i);
    header.writeUInt32LE(packed.length,18+i);header.writeUInt32LE(data.length,22+i);
    header.writeUInt16LE(1,26+i);header[header.length-1]=97;
  }
  end.writeUInt16LE(1,8);end.writeUInt16LE(1,10);end.writeUInt32LE(47,12);end.writeUInt32LE(31+packed.length,16);
  async function read(){await writeFile(path,Buffer.concat([local,packed,central,end]));return text((await openZip(path)).stream('a'));}
  assert.equal(await read(),'Bern');
  central[16]^=1;await assert.rejects(read(),/Corrupt/);
  central.writeUInt32LE(1,24);await assert.rejects(read(),/size exceeded/);
  end.writeUInt32LE(1000,12);await assert.rejects(read(),/bounds/);
});
