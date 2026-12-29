// How well the device keeps up. When pictures come late during the gestures, the map draws less often and the glass loses
// its blur: the page looks almost the same and answers again. The answer is kept for a day, so the next visit starts well.
const KEY='railview-light',DAY=86400e3,LATE=36;
let average=16;
const remembered=()=>{try{const age=Date.now()-Number(localStorage.getItem(KEY));return age>=0&&age<DAY;}catch{return false;}};
export const strain={
  high:false,
  // One picture of a gesture came `beat` milliseconds after the one before. A single late one proves nothing.
  feel(beat){
    if(strain.high||!(beat>0))return;
    average+=(Math.min(beat,70)-average)*.05;
    if(average>LATE){strain.spare();try{localStorage.setItem(KEY,Date.now());}catch{}}
  },
  spare(){strain.high=true;document.documentElement.dataset.glass='plain';}
};
if(globalThis.document&&remembered())strain.spare();
