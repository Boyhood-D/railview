import test from 'node:test';
import assert from 'node:assert/strict';
import {fastest} from '../web/journeys.js';

const journey=(id,wait,minutes,problem='')=>({id,wait:wait*60,e:{departure:0,arrival:minutes*60,problem}});

test('the first to arrive is the fastest, even if a later train is shorter',()=>{
  const list=[journey('19:10',9,111),journey('19:36',35,140),journey('20:10',69,110),journey('21:10',129,90)];
  assert.equal(fastest(list),'19:10');
  assert.equal(fastest([...list].reverse()),'19:10');
});
test('a later train that overtakes wins',()=>{
  assert.equal(fastest([journey('slow',5,150),journey('quick',35,80),journey('next',65,80)]),'quick');
});
test('when two arrive almost together, the shorter one wins',()=>{
  assert.equal(fastest([journey('early',5,120),journey('late',35,93),journey('next',65,93)]),'late');
  assert.equal(fastest([journey('early',5,120),journey('late',35,96),journey('next',65,96)]),'early');
});
test('a delay can change the winner',()=>{
  const list=delay=>[journey('a',9,60+delay),journey('b',20,60)];
  assert.equal(fastest(list(0)),'a');
  assert.equal(fastest(list(25)),'b');
});
test('with a time to arrive by, the shortest wins, then the last to leave',()=>{
  assert.equal(fastest([journey('a',10,60),journey('b',40,62),journey('c',50,90)],true),'b');
  assert.equal(fastest([journey('a',10,60),journey('b',40,80)],true),'a');
});
test('a journey that cannot be taken never wins, and one alone is not marked',()=>{
  assert.equal(fastest([journey('gone',-1,30),journey('off',5,30,'cancelled'),journey('a',9,60),journey('b',20,70)]),'a');
  for(const list of [[],[journey('a',5,60)],[journey('a',5,60),journey('gone',-1,90)]])assert.equal(fastest(list),null);
});
