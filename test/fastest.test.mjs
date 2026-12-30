import test from 'node:test';
import assert from 'node:assert/strict';
import {fastest} from '../web/journeys.js';

const journey=(id,wait,minutes,problem='')=>({id,wait,e:{departure:0,arrival:minutes*60,problem}});

test('the shortest journey is the fastest',()=>{
  assert.equal(fastest([journey('a',5,80),journey('b',35,60),journey('c',65,90)]),'b');
});
test('equal or nearly equal: the first to leave wins, whatever the order',()=>{
  const list=[journey('a',9,111),journey('b',34,140),journey('c',69,110),journey('d',129,110)];
  assert.equal(fastest(list),'a');
  assert.equal(fastest([...list].reverse()),'a');
});
test('a real gain beats an earlier departure, and a delay can change the winner',()=>{
  assert.equal(fastest([journey('a',9,110),journey('b',69,113),journey('c',90,140)]),'a');
  assert.equal(fastest([journey('a',9,116),journey('b',69,113),journey('c',90,140)]),'b');
});
test('a journey that cannot be taken never wins',()=>{
  assert.equal(fastest([journey('gone',-1,30),journey('off',5,30,'cancelled'),journey('a',9,60),journey('b',20,70)]),'a');
});
test('nothing to tell without a choice or a difference',()=>{
  for(const list of [[],[journey('a',5,60)],[journey('a',5,60),journey('b',35,60)],[journey('a',5,60),journey('b',35,62)],[journey('a',5,60),journey('gone',-1,90)]])assert.equal(fastest(list),null);
});
