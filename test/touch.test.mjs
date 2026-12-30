import test from 'node:test';
import assert from 'node:assert/strict';
import {tileGesture} from '../web/touch.js';

const tile={station:'Bern'},a={station:'Olten'},b={station:'Basel SBB'};
const start={tile,via:null};
const move=(state,over,x=10)=>tileGesture(state,'move',over,x,20);
const stay=state=>tileGesture(state,'stay');
const release=(state,over)=>tileGesture(state,'release',over);

test('Passing through, drifting and leaving a tile reset the hold',()=>{
  const pending=move(start,a);
  assert.equal(release(pending,b).via,null);
  assert.equal(move(pending,a,15),pending);
  assert.notEqual(move(move(pending,a,15),a,20),pending);
  for(const over of [tile,{},undefined])assert.equal(stay(move(pending,over)).via,null);
});

test('A pause sets one via until a new visit replaces or removes it',()=>{
  const first=stay(move(start,a));
  assert.equal(first.via,a);
  assert.equal(move(first,a,40),first);
  const second=stay(move(first,b));
  assert.equal(second.via,b);
  assert.equal(stay(move(move(second,a),b)).via,null);
});

test('Dropping on the via makes it the destination, outside cancels',()=>{
  const state=stay(move(start,a));
  assert.deepEqual(release(state,b),{end:b,via:a});
  assert.deepEqual(release(state,a),{end:a,via:null});
  for(const over of [undefined,tile])assert.deepEqual(release(state,over),{end:null,via:null});
});

test('a pause on the arrival keeps the via chosen before',()=>{
  const from={},via={station:'Bern'},arrival={station:'Olten'},other={station:'Thun'};
  let state=stay(move({tile:from,via:null},via));
  state=stay(move(state,arrival));
  assert.deepEqual(release(state,arrival),{end:arrival,via});
  // Going on after the pause makes it the new via.
  assert.deepEqual(release(move(state,other),other),{end:other,via:arrival});
});
