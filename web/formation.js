// Coaches of a train and how full it should be, from the files made by scripts/train-data.mjs.

// Part of a trip served by a set of coaches: positions in its calls, or null when the times do not fit.
export function sectionOf(calls,start,end){
  // The stop whose time is the closest, within three minutes.
  const near=(minute,column)=>{let best=-1,least=3.001;for(let i=0;i<calls.length;i+=3){const gap=Math.abs(calls[i+column]/60-minute);if(gap<least){least=gap;best=i;}}return best;};
  const from=near(start,2),to=near(end,1);
  return from>=0&&to>from?{from,to}:null;
}
// Sets of coaches of a train on its day: [{coaches,toilets,from,to}], or null when the plan is unknown.
export function unitsOf(file,train){
  if(String(train.owner)!=='11')return null;
  const weekday=(new Date(train.day).getUTCDay()+6)%7,plan=file?.trains[train.number]?.find(([mask])=>mask>>weekday&1);
  if(!plan)return null;
  const units=plan.slice(1).map(([block,start,end])=>({coaches:file.blocks[block].slice(1),toilets:file.blocks[block][0],...sectionOf(train.calls,start,end)}));
  return units.every(unit=>unit.to)?units:null;
}
// Expected crowding when the train leaves each of its stops: [[first class, second class]…], from 0 (unknown) to 3.
export function crowdOf(file,train){
  const changes=file?.[train.owner]?.[train.number],{calls,index}=train,result=[];
  if(!changes)return null;
  let level=0,next=0;
  for(let i=0;i<calls.length;i+=3){
    const station=Number(index.stations[calls[i]][4]);
    for(let n=next;n<changes.length;n+=2)if(changes[n]===station){level=changes[n+1];next=n+2;break;}
    result.push([level>>2,level&3]);
  }
  return result;
}
