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
test('a much shorter ride makes up for a few minutes, not for many',()=>{
  // Bern to Olten: 47 minutes on board, or 26 and there six minutes later.
  assert.equal(fastest([journey('19:07',0,47),journey('19:34',27,26)]),'19:34');
  // Zurich to Bern: 1 h 18, or 56 minutes and there four minutes later.
  assert.equal(fastest([journey('19:06',0,78),journey('19:32',26,56)]),'19:32');
  assert.equal(fastest([journey('early',5,100),journey('late',60,65)]),'early');
});
test('a delay can change the winner',()=>{
  const list=delay=>[journey('a',9,60+delay),journey('b',20,60)];
  assert.equal(fastest(list(0)),'a');
  assert.equal(fastest(list(25)),'b');
});
test('with a time to arrive by, leaving late and riding little win',()=>{
  assert.equal(fastest([journey('a',10,60),journey('b',40,62),journey('c',50,95)],true),'b');
  assert.equal(fastest([journey('a',10,60),journey('b',70,60)],true),'b');
});
test('a journey that cannot be taken never wins, and one alone is not marked',()=>{
  assert.equal(fastest([journey('gone',-1,30),journey('off',5,30,'cancelled'),journey('a',9,60),journey('b',20,70)]),'a');
  for(const list of [[],[journey('a',5,60)],[journey('a',5,60),journey('gone',-1,90)]])assert.equal(fastest(list),null);
});
