// The coaches of today's trains and the platform sector where each one stops, from the files written by
// .github/workflows/sectors.yml. One small file is read when a train is opened.
import {limitedJSON} from './remote.js';
import {groupOf} from './trains.js';

const FILES='https://raw.githubusercontent.com/Boyhood-D/railview/',OFTEN=2*3600e3,AGAIN=2*60e3;
const WHEELCHAIR=1,BIKES=2,FOOD=4,FAMILY=8,BUSINESS=16,CLOSED=32,FIRST=64,UNSERVED=128;
// The companies that publish something: nothing is asked for the others. Two branches, `coaches` for long-distance trains and `regional`.
const published={long:['11','33','82','86','72'],regional:['11','33','65','72']};
const digits=value=>String(value).match(/\d+/)?.[0]??'';
// Nothing from the network is trusted: a train is only used when each of its stops has the expected form.
export function stopOf(file,train,station){
  const row=Array.isArray(file?.sets)&&file.day===train.day?file.trains?.[train.owner+':'+train.number]:null;
  if(!Array.isArray(row)||row.length>2048||row.length%4)return null;
  for(let i=0;i+3<row.length;i+=4)if(row[i]===station){
    const [track,at,sectors]=row.slice(i+1,i+4),set=Number.isInteger(at)?file.sets[at]:null;
    if(typeof track!=='string'||track.length>16||typeof sectors!=='string'||!/^[A-Z-]{1,40}$/.test(sectors)||!Array.isArray(set)||set.length!==sectors.length*3||!set.every(Number.isInteger)||set.some((v,n)=>n%3===0&&(v<0||v>3)))return null;
    return {track,set,sectors};
  }
  return null;
}
// What the page draws: units of coaches as in the yearly plan, with number and sector. The seats come from the plan when it
// describes the same train, in this direction or the other. `platform` is the one known now: on another, the sectors say nothing.
export function todayUnits(stop,planned,platform){
  if(!stop)return null;
  const {set,track,sectors}=stop,same=Boolean(track)&&digits(platform)===digits(track),units=[];
  for(let i=0;i<sectors.length;i++){
    if(set[3*i+2]&FIRST||!units.length)units.push([]);
    units.at(-1).push({type:set[3*i],number:set[3*i+1],signs:set[3*i+2],sector:same&&sectors[i]!=='-'?sectors[i]:''});
  }
  // Each unit is looked for on its own: today's train can be shorter or longer than the usual one.
  const usual=(planned??[]).flatMap(({coaches})=>[coaches,coaches.toReversed()]);
  return units.map(unit=>{
    const match=usual.find(coaches=>coaches.length===unit.length&&coaches.every((coach,i)=>coach[0]===unit[i].type&&Boolean(coach[5])===Boolean(unit[i].signs&FOOD)));
    return {
      places:unit.map(({number,sector,signs})=>({number,sector,closed:Boolean(signs&CLOSED)})),
      coaches:unit.map(({type,signs},i)=>{
        const known=match?.[i],has=sign=>Number((signs&sign)>0);
        // A number of wheelchair spaces below zero: there are some, nobody says how many.
        return [type,known?.[1]??0,known?.[2]??0,has(WHEELCHAIR)?known?.[3]||-1:0,has(BIKES),signs&UNSERVED?0:has(FOOD),known?.[6]??-1,has(FAMILY),has(BUSINESS),known?.[9]??0,known?.[10]??0];
      })
    };
  });
}
export function createSectors({onChange}){
  const files=new Map();
  return {
    // The file is asked for when it is missing or old; what is already known is given meanwhile.
    of(train,station,today){
      if(!train.number||train.day!==today)return null;
      const kind=groupOf(train.line)==='long'?'long':'regional',name=(kind==='long'?'coaches/':'regional/')+train.number%100;
      if(!published[kind].includes(String(train.owner)))return null;
      const entry=files.get(name)??{next:0,file:null};
      files.set(name,entry);
      if(Date.now()>=entry.next&&!document.hidden&&navigator.onLine){
        entry.next=Date.now()+OFTEN;
        fetch(FILES+name+'.json',{signal:AbortSignal.timeout(15000),referrerPolicy:'no-referrer',credentials:'omit'})
          .then(response=>{if(!response.ok)throw Error('No coaches');return limitedJSON(response,2<<20);})
          .then(file=>{entry.file=file;if(file?.day!==today)entry.next=Date.now()+10*60e3;onChange();}).catch(()=>{entry.next=Date.now()+AGAIN;});
      }
      return stopOf(entry.file,train,station);
    }
  };
}
