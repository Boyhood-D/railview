// Reads the official disruptions and keeps what the page can show: node scripts/alerts.mjs OUTPUT.json
// The key of opentransportdata.swiss comes from the environment (KEYAPI) and is never written anywhere.
import {readFileSync,writeFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
import {companies} from '../web/liveries.js';

const FEED='https://api.opentransportdata.swiss/la/gtfs-sa?format=JSON',LANGUAGES=['fr','de','it','en'],AHEAD=12*3600;
// Texts carry links and other tags: only the words are kept. Any sign of a tag left over goes too, and each entity is read once.
const signs={nbsp:' ',amp:'&',quot:'"',apos:"'",lt:'‹',gt:'›'};
const plain=text=>String(text??'').split(/<br\s*\/?>/i).join('\n').split(/<[^<>]*>/).join('').replace(/[<>]/g,'').replace(/&(nbsp|amp|quot|apos|lt|gt);/g,(_,name)=>signs[name]).replace(/[ \t]+/g,' ').replace(/ ?\n ?/g,'\n').trim();
const inFour=(field,most)=>{
  const said=Object.fromEntries((field?.translation??[]).map(({language,text})=>[String(language).slice(0,2),plain(text).slice(0,most)]));
  return LANGUAGES.map(l=>said[l]||said.de||said.fr||said.en||said.it||'');
};
// "ch:1:sloid:3000", "ch:1:sloid:3000:4:7", "8503000:0:7": the number of the station.
export function stationOf(id){
  const [,sloid]=String(id).match(/^ch:1:sloid:(\d+)/)??[],[,number]=String(id).match(/^(\d{7})(?!\d)/)??[];
  return sloid?8500000+Number(sloid):number?Number(number):0;
}
// A trip is named by its company, its number and its day: "11:779:2026-12-29".
export function tripOf({agencyId,trip}){
  const [,number]=String(trip?.originalTripId).match(/^ch:1:sjyid:\d+:(\d+)-/)??[],[,y,m,d]=String(trip?.startDate).match(/^(\d{4})(\d\d)(\d\d)$/)??[];
  return number&&y?[agencyId,number,[y,m,d].join('-')].join(':'):'';
}
// Alerts under way or coming in the next hours, for the companies on the map. The same text about several places becomes one.
export function compact(feed,now,known=new Set(Object.keys(companies))){
  const alerts=new Map();
  for(const {alert} of feed.entity??[]){
    const periods=(alert?.activePeriod??[]).map(p=>[Number(p.start)||0,Number(p.end)||4e9]).filter(([start,end])=>end>now&&start<now+AHEAD);
    if(!periods.length)continue;
    const trains=new Set(),stations=new Set();
    for(const place of alert.informedEntity??[]){
      if(!known.has(String(place.agencyId)))continue;
      const trip=place.trip?tripOf(place):'',station=place.stopId&&!place.routeId?stationOf(place.stopId):0;
      if(trip)trains.add(trip);if(station)stations.add(station);
    }
    if(!trains.size&&!stations.size)continue;
    // A lift or a passage out of use concerns its station, not the hundred trains that stop there.
    if(stations.size===1&&trains.size>20)trains.clear();
    const title=inFour(alert.headerText,160),text=inFour(alert.descriptionText,900);
    if(!text[0]&&!title[0])continue;
    const [start,end]=[Math.min(...periods.map(p=>p[0])),Math.max(...periods.map(p=>p[1]))],key=JSON.stringify([title[1],text[1]]),same=alerts.get(key);
    if(same){for(const t of trains)same.trains.add(t);for(const s of stations)same.stations.add(s);same.start=Math.min(same.start,start);same.end=Math.max(same.end,end);}
    // "Information" says nothing: the text is enough.
    else alerts.set(key,{works:/CONSTRUCTION|MAINTENANCE/.test(alert.cause),start,end,title:/^Information/.test(title[1])?null:title,text,trains,stations});
  }
  // Only the days that the page can show.
  const days=new Set([-1,0,1].map(n=>new Date((now+n*86400)*1000).toISOString().slice(0,10)));
  const list=[...alerts.values()].map(a=>({...a,trains:[...a.trains].filter(t=>days.has(t.slice(-10))).sort(),stations:[...a.stations].sort()})).filter(a=>a.trains.length||a.stations.length);
  return {time:Number(feed.header?.timestamp)||now,alerts:list.sort((a,b)=>Number(a.works)-Number(b.works)||b.start-a.start)};
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  const [output,sample]=process.argv.slice(2);
  if(!output)throw Error('Usage: node scripts/alerts.mjs OUTPUT.json');
  let feed;
  if(sample)feed=JSON.parse(readFileSync(sample,'utf8'));
  else{
    const response=await fetch(FEED,{headers:{Authorization:'Bearer '+process.env.KEYAPI,'User-Agent':'RailView'},signal:AbortSignal.timeout(60000)});
    if(!response.ok)throw Error('The disruptions did not come: '+response.status);
    feed=await response.json();
  }
  if(!Array.isArray(feed.entity))throw Error('Unknown answer');
  const result=compact(feed,sample?Number(feed.header.timestamp):Math.floor(Date.now()/1000));
  writeFileSync(output,JSON.stringify(result));
  console.log(result.alerts.length+' disruptions from '+feed.entity.length+' messages');
}
