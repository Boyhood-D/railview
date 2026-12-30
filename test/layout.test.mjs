import test from 'node:test';
import assert from 'node:assert/strict';
import {displayedDelay,momentOf} from '../web/trains.js';
import {homeRoutes,homeStations,recentDestinations,nextDeparture} from '../web/pages.js';
import {currentAlerts,readAlerts} from '../web/alerts.js';
import {readFileSync} from 'node:fs';

test('the little train fits inside the second line without borrowing height',()=>{
  const css=readFileSync(new URL('../web/app.css',import.meta.url),'utf8');
  const rule=css.match(/\.greeting \.little\{([^}]+)/)[1];
  const size=Number(rule.match(/font-size:([.\d]+)em/)[1]);
  const height=Number(rule.match(/height:([.\d]+)em/)[1]);
  assert.ok(size*height<=Number(css.match(/\.greeting\{[^}]*line-height:([.\d]+)/)[1]));
  assert.match(rule,/min-width:0;/);
  assert.doesNotMatch(rule,/margin[^:]*:-/);
});

test('home station choices respect priority, validity and the five-chip limit',()=>{
  const places=new Set(['Zürich HB','Bern','Genève','Lausanne','Basel SBB','A','B']);
  const result=homeStations(['bad','A'],['B','A','Bern'],'Lausanne',places);
  assert.deepEqual(result,{station:'Lausanne',names:['A','B','Bern','Zürich HB','Genève']});
  assert.equal(homeStations(['A'],['B'],'bad',places).station,'A');
  assert.equal(homeStations([],['B'],{},places).station,'B');
  assert.equal(homeStations([],42,null,places).station,'Zürich HB');
});

test('home journeys keep distinct via stops and exclude obsolete stations',()=>{
  const a={from:'A',to:'B'},b={...a,via:'C'},c={from:'B',to:'A'};
  assert.deepEqual(homeRoutes([a,{...a,to:'old'}],[a,b,c,{...a,to:'D'}],name=>name!=='old'),[a,b,c]);
});

test('traffic shows current disruptions once, by reach before works',()=>{
  const item=(name,stations,extra={})=>({title:null,text:Array(4).fill(name),start:100,end:200,stations,...extra});
  const feed=readAlerts({time:100,alerts:[item('works',[1,2,3],{works:true}),item('local',[1]),item('line',[1,2]),item('local',[1]),item('later',[1],{start:101}),item('over',[1],{end:100})]});
  assert.deepEqual(currentAlerts(feed,100).map(i=>i.alert.text[0]),['line','local','works']);
  assert.deepEqual(currentAlerts(feed,200),[]);
  assert.deepEqual(currentAlerts({...feed,time:-30000},100),[]);
});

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
