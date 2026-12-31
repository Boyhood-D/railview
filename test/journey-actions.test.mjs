import test from 'node:test';
import assert from 'node:assert/strict';
import {searchable,searchStations,suggestStations} from '../web/trains.js';
import {arrivalText,returnMoment} from '../web/pages.js';
import {expect} from '../web/journeys.js';
import {compose} from '../web/waiting.js';

test('Station suggestions respect spelling, distance and timetable order',()=>{
  const places=['Zürich HB','Lausanne','Luzern','Bellinzona','Zürich Flughafen','Zürich Stadelhofen','Zürich Altstetten'].map(name=>({name,search:searchable(name)}));
  for(const [i,q] of ['Zurik','Lozane','Luzren','Bellinzonna'].entries()){
    assert.deepEqual(searchStations(places,q),[]);
    assert.equal(suggestStations(places,q)[0],places[i]);
  }
  assert.equal(suggestStations(places,'Zurik').length,3);
  for(const q of ['xqzt','Zür','Luzxx','Zuri1'])assert.deepEqual(suggestStations(places,q),[]);
  assert.deepEqual(suggestStations([{search:'bern'},{search:'bern wankdorf'}],'bernyy'),[]);
  const matches=suggestStations([{search:'abcdef'},{search:'abcdxy'}],'abcdxz');
  assert.equal(matches[0].search,'abcdxy');
});

test('Station suggestions follow the sound for any station',()=>{
  const places=['Neuchâtel','Genève','Fribourg/Freiburg','Schaffhausen','Interlaken Ost','Olten'].map(name=>({name,search:searchable(name)}));
  for(const [i,q] of ['Nöchatel','Jeneve','Friburg','Schafausen','Interlacken','Olteen'].entries())assert.equal(suggestStations(places,q)[0],places[i],q);
});

test('Arrival sharing uses live calls and omits disrupted journeys',()=>{
  const day='2026-12-31',train={day,line:'IC 1',calls:[0,0,70200,1,73200,73200],index:{stations:[['Zürich HB'],['Bern']]}};
  const journey=compose([{key:'a',start:0,end:3}],[train],day);
  const live=new Map([['a',{calls:[0,0,70320,1,73440,73440]}]]);
  const e=expect(journey,live);
  assert.equal(arrivalText(journey,e,day),'J’arrive à Bern à 20:24 (IC 1, départ de Zürich HB à 19:32).');
  assert.match(arrivalText(journey,e,'2026-12-30'),/demain/);
  for(const problem of ['cancelled','missed'])assert.equal(arrivalText(journey,{...e,problem},day),'');
});

test('Return departures round up across midnight and year boundaries',()=>{
  const day='2026-12-31';
  assert.equal(returnMoment('2027-03-28',7080).seconds,10800);
  assert.equal(returnMoment(day,600).seconds,600);
  assert.equal(returnMoment(day,601).seconds,900);
  assert.equal(returnMoment(day,86399).day,'2027-01-01');
  assert.equal(returnMoment(day,86401).seconds,300);
  const late=returnMoment(day,86200,{day:'2027-01-01',seconds:361});
  assert.equal(late.day,'2027-01-01');
  assert.equal(late.seconds,600);
});

test('A late arrival changes the shared day and the return date together',()=>{
  const day='2026-12-31',train={day,line:'IR 15',calls:[0,0,84000,1,86340,86340],index:{stations:[['Bern'],['Luzern']]}};
  const journey=compose([{key:'a',start:0,end:3}],[train],day);
  const e=expect(journey,new Map([['a',{calls:[0,0,84000,1,86580,86580]}]]));
  assert.match(arrivalText(journey,e,day),/00:03 demain .*23:20/);
  assert.equal(returnMoment(day,e.arrival).day,'2027-01-01');
  assert.equal(returnMoment(day,e.arrival).seconds,300);
});

test('suggestions recognise alternate names and phonetic endings',()=>{
  const places=['Montreux','St. Gallen','Schaffhausen'].map(name=>({search:searchable(name)}));
  for(const [i,q] of ['Montr\u00f6','Sant Gall','Schaffouse'].entries())assert.equal(suggestStations(places,q)[0],places[i]);
});
