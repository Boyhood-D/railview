import test from 'node:test';
import assert from 'node:assert/strict';
import {fastest,nextRun,createPlanner,through,instant,expect,stepNow,noticeAt,platformChange} from '../web/journeys.js';
import {compose,readArrival} from '../web/waiting.js';
import {publicLink} from '../web/dom.js';
import * as live from '../web/live.js';
import * as trains from '../web/trains.js';
import {journeyDuration,createPages,arrivalWindow,beforeArrival,previousPage,commuteChoices,commuteEnds} from '../web/pages.js';

test('shared links keep only the requested route and the site path',()=>{
  const base='https://alice:secret@example.org/railview/?private=1#gare=Bern';
  assert.equal(publicLink(base,'#trajet=A%7CB'),'https://example.org/railview/#trajet=A%7CB');
  assert.equal(publicLink(base,'/railview/?private=1'),'https://example.org/railview/');
});

const day='2026-03-29',index={stations:['A','B','C','D','E'].map((name,i)=>[name,[0,20000,21000,40000,1000][i],0,'1',i])};
const plan=(...calls)=>createPlanner([{day,index,offset:0,trips:calls.map((row,i)=>[i,'IC',i+1,0,row])}],day);
const planner=plan([0,1000,1000,1,2000,2000],[2,2300,2300,3,3000,3000],[3,5000,5000,4,6000,6000]);
const first=(from,to)=>planner.search(from,to,0)[0];
const share=j=>compose(readArrival(j.id),j.trains.map(t=>t.train),day);

test('a faster local to the via stop cannot hide a through train',()=>{
  const p=plan([0,1000,1000,1,2000,2010,3,3000,3000],[0,1000,1000,1,1940,1940]);
  const [direct]=through(p,'A','B','D',900,{changes:0});
  assert.equal(direct?.arrival,3000);
  assert.equal(through(p,'A','B','D',3000,{changes:0,arrive:true})[0]?.id,direct.id);
  assert.deepEqual(through(p,'A','B','D',900,{changes:0,cancelled:new Set([direct.trains[0].key])}),[]);
});
test('old links recover the transfer and reject distant stations',()=>{
  const j=first('A','D'),[a,b]=j.trains,legs=readArrival(j.trains.map(t=>[t.key,t.start,t.end].join('~')).join('|'));
  const restored=compose(legs,[a.train,b.train],day);
  assert.equal(expect(restored,new Map([[a.key,{calls:[0,1000,1000,1,2240,2240]}]])).problem,'missed');
  assert.equal(compose(legs,[a.train,{...b.train,calls:[0,2300,2300,3,3000,3000]}],day),null);
});
test('shared walks preserve both endpoints and times',()=>{
  const j=share(first('E','C'));
  assert.deepEqual([j.from,j.to,j.departure,j.arrival],['E','C',760,2240]);
});
test('walking to another destination changes the key',()=>assert.notEqual(first('A','B').id,first('A','C').id));
test('Zurich civil time before both clock changes',()=>{
  assert.equal(instant(day,5400).toISOString(),'2026-03-29T00:30:00.000Z');
  assert.equal(instant('2026-10-25',5400).toISOString(),'2026-10-24T23:30:00.000Z');
});
test('only a forecast on the last ride predicts arrival',()=>{
  const j=first('A','D'),[a,b]=j.trains,data=new Map([[a.key,{delay:0,calls:a.train.calls}]]);
  assert.equal(expect(j,data).arrivalKnown,false);
  data.set(b.key,{delay:0,calls:b.train.calls});assert.equal(expect(j,data).arrivalKnown,true);
});
test('a platform alone survives and preserves a recent forecast',()=>{
  const j=first('A','B'),ride=j.trains[0],trip=[1,'IC',1,0,ride.train.calls];
  const [entry]=live.matchBoard([{number:1,stop:{departure:day+'T00:33:20',delay:null,prognosis:{platform:'4'}}}],[{day,index,trips:[trip]}],1);
  const old={delay:3,time:100,calls:[1],complete:true};
  const e=expect(j,new Map([[entry.key,live.mergeLive(undefined,entry,101)]]));
  assert.equal(e.arrivalKnown,false);assert.deepEqual(e.trains[0].leave,{platform:'4',changed:true});
  assert.equal(live.mergeLive(undefined,entry,101).platforms.B,'4');
  const result=live.mergeLive(old,entry,101);
  assert.deepEqual([result.delay,result.platforms.B,result.time],[3,'4',100]);
});
test('civil dates must exist',()=>{
  for(const date of ['2027-05-00','2027-02-29','2027-04-31'])assert.equal(trains.validDay(date),false);
  assert.equal(trains.validDay('2028-02-29'),true);
});
test('legacy favourites migrate in one write and failed changes roll back',t=>{
  const data=new Map([['railview-favourites','["A"]'],['railview-labels','{"A":"Home"}'],['railview-routes','[{"from":"A","to":"B"}]']]);
  const messages=[],writes=[],listen=()=>{};
  const mock=(name,value)=>{
    const old=Object.getOwnPropertyDescriptor(globalThis,name);
    t.after(()=>{if(old)Object.defineProperty(globalThis,name,old);else delete globalThis[name];});
    Object.defineProperty(globalThis,name,{configurable:true,value});
  };
  mock('document',{getElementById:()=>({addEventListener:listen}),querySelectorAll:()=>[],addEventListener:listen});
  mock('addEventListener',listen);mock('ResizeObserver',class{observe(){}});
  mock('localStorage',{getItem:key=>data.get(key)??null,setItem(key,value){
    writes.push(key);if(writes.length>1)throw Error('quota');data.set(key,value);
  }});
  const pages=createPages({toast:message=>messages.push(message),refresh:listen,editions:()=>[{first:'2026-12-13',last:'2027-12-11'}]});
  const stale=createPages({toast:message=>messages.push(message),refresh:listen});
  pages.setWhen('D2027-05-00T08:00');assert.equal(pages.route().moment,null);
  assert.equal(pages.toggleStation('B'),true);
  assert.deepEqual(writes,['railview-saved']);
  assert.deepEqual(JSON.parse(data.get(writes[0])),{favourites:['A','B'],labels:{A:'Home'},routes:[{from:'A',to:'B',via:'',label:''}],trains:[]});
  assert.equal(stale.toggleStation('D'),false);
  assert.deepEqual(stale.stations(),['A','B']);
  assert.equal(writes.length,1);
  assert.equal(pages.toggleStation('C'),false);
  assert.deepEqual(pages.stations(),['A','B']);assert.match(messages.at(-1),/Impossible/);
});
test('walking guidance counts down to leaving on foot',()=>{
  const e=expect(first('E','B'),new Map());
  assert.deepEqual([stepNow(e,700).at,stepNow(e,700).wait,stepNow(e,820).kind],['E',60,'lateWalk']);
});

test('station access uses the live train and overlaps the initial walk',()=>{
  const j=first('E','C'),now={day,seconds:700},live=new Map(),list=[j];
  assert.equal(commuteChoices(list,live,now,0).wait,60);
  assert.equal(commuteChoices(list,live,now,5).left,0);
  assert.equal(commuteChoices(list,live,now,10),undefined);
  live.set(j.trains[0].key,{calls:[0,1360,1360,1,2360,2360]});
  assert.equal(commuteChoices(list,live,now,5).left,360);
  const trains=plan([0,800,800,1,1400,1400],[0,1300,1300,1,1900,1900]).search('A','B',0);
  assert.equal(commuteChoices(trains,new Map(),now,5).journey.departure,1300);
  assert.equal(trains.length,2);
});
test('commute weekdays use the Swiss calendar day and retain the night return',()=>{
  const ends={home:'A',work:'B'},settings={weekday0:'on',returnHour:'14'};
  const at=seconds=>commuteEnds(ends,{day,seconds},key=>settings[key]);
  assert.deepEqual(at(3600),['B','A']);
  assert.deepEqual(at(13*3600),['A','B']);
  assert.deepEqual(at(14*3600),['B','A']);
  settings.weekday0='off';assert.equal(at(36000),null);
});
test('earlier pages cross midnight and clip to the first published day',()=>{
  const first={day,departure:120,arrival:900},end=beforeArrival(first);
  const prior=arrivalWindow(end,'2026-03-28'),clipped=arrivalWindow(end,day);
  assert.deepEqual([prior.moment.day,prior.end],['2026-03-28',87299]);
  assert.deepEqual([clipped.moment.day,clipped.moment.seconds,clipped.end],[day,0,899]);
  const late={day:end.yesterday,departure:86000},early={day:end.yesterday,departure:86460};
  assert.deepEqual(previousPage([first,early,late],first),[late,early]);
  assert.deepEqual(previousPage([first,early,late],first,1),[early]);
  assert.equal(beforeArrival({day,arrival:86400}).seconds,86399);
});
test('a short ride waits for the previous live stop, or halfway on a single hop',()=>{
  const leg={start:0,end:6,train:{offset:86400,calls:[0,86500,86500,1,86600,86620,2,86800,86800]}};
  const ride={leg,departure:100,arrival:400};
  assert.equal(noticeAt(ride,2),280);
  assert.equal(noticeAt(ride,10),200);
  ride.live={calls:[0,86500,86500,1,86650,86670,2,86800,86800]};
  assert.equal(noticeAt(ride,10),250);
  const flat={calls:[0,86500,86500,1,86800,86800,2,86800,86800]};
  assert.equal(noticeAt({...ride,live:flat},10),250);
  assert.equal(noticeAt({...ride,leg:{...leg,end:3}},10),250);
});
test('platform observations ignore gaps, initial values and repeated changes',()=>{
  let state;
  const heard=[];
  for(const track of [null,'7',undefined,'7','12','12','','7','12','14']){
    const next=platformChange(state,track);
    if(next!==state&&next?.changed)heard.push(track);
    state=next;
  }
  assert.deepEqual(heard,['12','7','14']);
});

test('access counts elapsed minutes across the Zurich spring gap',()=>{
  const rides=plan([0,11100,11100,1,12000,12000]).search('A','B',0);
  const now={day,seconds:6900}; // 01:55 to 03:05 is ten minutes
  assert.equal(commuteChoices(rides,new Map(),now,5).left,300);
  assert.equal(commuteChoices(rides,new Map(),now,15),undefined);
});
test('fresh platform reports survive, and a restored trip clears cancellation',()=>{
  const report={complete:true,delay:null,cancelled:false,platforms:{A:'2'}};
  const old=live.mergeLive(undefined,report,10);
  assert.equal(live.mergeLive(old,report,20).time,20);
  assert.equal(live.mergeLive({...old,cancelled:true},report,20).cancelled,false);
});

import {readTable} from '../scripts/gtfs.mjs';

test('a transfer at the via stop leaves no second change for a faster detour',()=>{
  const stations=['A','B','C','D'].map((name,i)=>[name,i*20000,0]);
  const rows=[[0,600,600,1,1200,1200],[1,1500,1500,3,6000,6000]];
  for(const t of [1500,2100,2700])rows.push([1,t,t,2,t+240,t+240],[2,t+480,t+480,3,t+720,t+720]);
  for(const arrive of [false,true]){
    const trips=rows.map((row,i)=>[i,'IC',i+1,0,arrive?[3-row[3],7200-row[4],7200-row[4],3-row[0],7200-row[1],7200-row[1]]:row]);
    const p=createPlanner([{day,index:{stations},offset:0,trips}],day);
    const [j]=through(p,'A',arrive?'C':'B','D',arrive?7200:0,{arrive,changes:1});
    assert.equal(j?.changes,1);
  }
});

test('a delayed arrival beyond the deadline cannot win',()=>{
  const rows=[10,20,30].map(wait=>({id:wait,wait,e:{departure:86000+wait,arrival:86050+wait}}));
  assert.equal(fastest(rows,true,70),20);
});

test('a cancellation stays visible until departure at the saved stop',()=>{
  const row=[0,'IC',1,0,[0,600,600,1,1200,1260,3,1800,1800]];
  const timetable={...index,services:[[day,day,127,{}]]},live=new Map([[trains.keyOf(day,row),{cancelled:true}]]);
  const run=seconds=>nextRun([row],timetable,'B',{day,seconds},{live});
  assert.equal(run(1200)?.start,3);
  assert.equal(run(1260),null);
});

test('GTFS stop times can put stop_id before trip_id',async()=>{
  const rows=[],zip={stream:()=>[Buffer.from('stop_id,trip_id\nBern,IC1\n')]};
  await readTable(zip,'stop_times.txt',['trip_id','stop_id'],row=>rows.push(row),{skip:line=>!line.startsWith('IC1,')});
  assert.deepEqual(rows,[['IC1','Bern']]);
});

test('displayed durations follow elapsed time across both Swiss clock changes',()=>{
  assert.equal(journeyDuration('2027-03-28',{departure:100*60,arrival:204*60}),44*60);
  assert.equal(journeyDuration('2027-10-31',{departure:106*60,arrival:209*60}),163*60);
  assert.equal(journeyDuration('2027-03-28',{departure:150*60,arrival:190*60}),40*60);
  assert.equal(journeyDuration('2026-12-31',{departure:85800,arrival:87000}),1200);
});

test('via searches reach the sixth half in both directions',()=>{
  for(const arrive of [false,true]){
    const rows=[];
    for(let i=0;i<5;i++){
      const t=1000+i*1200;
      rows.push([0,t,t,2,t+200,t+200],[2,t+600,t+600,1,t+800,t+800]);
    }
    rows.push([0,7500,7500,1,8000,8000],[1,8600,8600,3,9000,9000]);
    const reverse=row=>[row[3],10000-row[4],10000-row[4],row[0],10000-row[1],10000-row[1]];
    const apart={stations:index.stations.map(([name],i)=>[name,i*20000,0,'1',i])};
    const trips=(arrive?rows.map(reverse):rows).map((row,i)=>[i,'IC',i+1,0,row]);
    const p=createPlanner([{day,index:apart,offset:0,trips}],day);
    const halves=arrive?p.before('B','A',10000):p.search('A','B',0);
    assert.deepEqual(halves.map(j=>j.changes),[1,1,1,1,1]);
    const list=through(p,arrive?'D':'A','B',arrive?'A':'D',arrive?10000:0,{arrive,changes:1});
    assert.deepEqual(list.map(j=>[j.departure,j.arrival]),[arrive?[1000,2500]:[7500,9000]]);
  }
});

test('search returns the current train and drops stops already passed',()=>{
  let reads=0;
  const index={stations:[['A'],{get 0(){reads++;return 'Middle';}},['B']]};
  const train={index,day,line:'IC',number:1,destination:'B',pos:0,calls:[0,0,0,1,1,1,2,2,2]};
  const search=t=>trains.searchTrains([t],'middle');
  assert.equal(search(train)[0],train);
  const moving={...train,x:23};
  assert.equal(search(moving)[0],moving);
  assert.equal(reads,1);
  assert.deepEqual(search({...train,pos:6}),[]);
  assert.equal(search({...train,day:'2026-03-30'}).length,1);
  assert.deepEqual(trains.searchTrains([train],'unknown'),[]);
});
