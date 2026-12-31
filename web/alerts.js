// Official disruptions: works, closed lines, full trains, lifts out of order. A small file, written every few minutes by
// .github/workflows/alerts.yml, is read when a page needs it. It says nothing about what the visitor is looking at.
import {limitedJSON} from './remote.js';
import {language} from './lang.js';

const FILE='https://raw.githubusercontent.com/Boyhood-D/railview/live/alerts.json',OFTEN=10*60e3,AGAIN=2*60e3,OLD=6*3600;
const four=value=>Array.isArray(value)&&value.length===4&&value.every(text=>typeof text==='string'&&text.length<1000);
// Nothing from the network is trusted: what does not have the expected form is left out.
export function readAlerts(data){
  const all=[],trains=new Map(),stations=new Map(),add=(map,key,alert)=>{if(!map.has(key))map.set(key,[]);map.get(key).push(alert);};
  for(const item of Array.isArray(data?.alerts)?data.alerts.slice(0,1000):[]){
    if(!item||!four(item.text)||item.title!==null&&!four(item.title)||!Number.isFinite(item.start)||!Number.isFinite(item.end))continue;
    const alert={id:item.start+'/'+(item.title?.[0]??'')+item.text[0].slice(0,80),title:item.title,text:item.text,start:item.start,end:item.end};
    let reach=0;
    for(const key of Array.isArray(item.trains)?item.trains:[])if(typeof key==='string'){add(trains,key,alert);reach++;}
    for(const number of Array.isArray(item.stations)?item.stations:[])if(Number.isInteger(number)){add(stations,number,alert);reach++;}
    if(reach)all.push({alert,reach,works:item.works===true});
  }
  // The feed has no severity field. Prefer unplanned disruptions with wider impact.
  all.sort((a,b)=>a.works-b.works||b.reach-a.reach||b.alert.start-a.alert.start);
  return {all,time:Number.isFinite(data?.time)?data.time:0,trains,stations};
}
export function currentAlerts(known,seconds){
  if(!known||seconds-known.time>OLD)return [];
  const seen=new Set();
  return known.all.filter(({alert})=>{
    const key=alert.title?.[1]||alert.id;
    if(alert.start>seconds||seconds>=alert.end||seen.has(key))return false;
    seen.add(key);return true;
  });
}
// What is told first, and the rest: a text without a title begins with its first sentence.
export function tell({title,text},at=['fr','de','it','en'].indexOf(language())){
  const words=text[at],name=title?.[at];
  if(name)return [name,words];
  if(words.length<=150)return [words,''];
  const cut=words.slice(0,140).search(/[.!?](?=\s[^.]*$)|\n(?=[^\n]*$)/);
  return cut>20?[words.slice(0,cut+1).trim(),words.slice(cut+1).trim()]:[words.slice(0,words.lastIndexOf(' ',130))+'…',words];
}
export function createAlerts({onChange}){
  let known=null,next=0,busy=false;
  async function need(){
    if(busy||Date.now()<next||document.hidden||!navigator.onLine)return;
    busy=true;next=Date.now()+OFTEN;
    try{
      const response=await fetch(FILE,{signal:AbortSignal.timeout(15000),referrerPolicy:'no-referrer',credentials:'omit'});
      if(!response.ok)throw Error('No disruptions');
      const latest=await limitedJSON(response,8<<20);
      if(!Number.isFinite(latest?.time)||latest.time>Date.now()/1000+300||!Array.isArray(latest.alerts))throw Error('Invalid disruptions');
      known=readAlerts(latest);onChange();
    }catch{next=Date.now()+AGAIN;}
    finally{busy=false;}
  }
  // Under way, or within two hours. An old file is worse than none.
  const now=(map,key)=>{const seconds=Date.now()/1000;return !known||seconds-known.time>OLD?[]:(known[map].get(key)??[]).filter(a=>a.end>seconds&&a.start<seconds+7200);};
  return {need,current:()=>currentAlerts(known,Date.now()/1000),time:()=>known?.time??0,train:({owner,number,day})=>now('trains',[owner,number,day].join(':')),station:number=>now('stations',number)};
}
