import test from 'node:test';
import assert from 'node:assert/strict';
import {displayedDelay,momentOf} from '../web/trains.js';
import {recentDestinations,nextDeparture} from '../web/pages.js';

test('delays follow the displayed minute across midnight',()=>{
  assert.equal(displayedDelay(600,659),0);
  assert.equal(displayedDelay(659,660),1);
  assert.equal(displayedDelay(86399,86400),1);
  assert.equal(displayedDelay(-1,60),2);
  assert.equal(displayedDelay(0,86400),0);
});

test('recent choices keep the selected end and skip duplicate or invalid routes',()=>{
  const recent=['A','B','B','C','D','E'].map((to,i)=>({from:String(i),to}));
  assert.deepEqual(recentDestinations(recent,{from:'A',via:'D'}),['B','C','E'].map(to=>({from:'A',to})));
  assert.deepEqual(recentDestinations(recent,{to:'A'}),['0','1','2'].map(from=>({from,to:'A'})));
  assert.deepEqual(recentDestinations(recent,{}),[recent[0],recent[1],recent[3]]);
});

test('an empty departure window advances twelve hours, an arrival starts there',()=>{
  const evening=momentOf('2026-12-31',18*3600);
  assert.deepEqual(nextDeparture(evening,false),momentOf('2027-01-01',6*3600));
  assert.deepEqual(nextDeparture(evening,true),evening);
});
