// Trains never jump. When a delay is learnt, or when a train leaves a station between two calculations, its place on the map
// changes at once: it is drawn on its way from where it was, for a moment.
import {positionOf} from './trains.js';

export function createSlides(lasting=1600){
  const slides=new Map();let until=0;
  const at=(train,seconds,time=performance.now())=>{
    const place=positionOf(train,seconds),slide=slides.size?slides.get(train.key):null;
    if(!slide)return place;
    const t=(time-slide.start)/lasting;
    if(t>=1){slides.delete(train.key);return place;}
    const rest=t<.5?1-4*t**3:(2-2*t)**3/2;
    place[0]+=slide.x*rest;place[1]+=slide.y*rest;return place;
  };
  return {
    at,
    // `least` is the smallest distance worth a movement, in the units of the map.
    note(old,value,seconds,least,time=performance.now()){
      if(!old.length)return;
      const before=new Map(old.map(train=>[train.key,train]));
      for(const train of value){
        const was=before.get(train.key);
        if(!was||was.times===train.times&&was.pos===train.pos&&was.atPlatform===train.atPlatform)continue;
        const [x,y]=at(was,seconds,time),[a,b]=positionOf(train,seconds);
        if(Math.hypot(x-a,y-b)>least){slides.set(train.key,{x:x-a,y:y-b,start:time});until=time+lasting;}else slides.delete(train.key);
      }
    },
    // Says whether pictures are still needed, and forgets everything once they are not.
    moving(time=performance.now()){if(slides.size&&time>=until)slides.clear();return slides.size>0;},
    clear(){slides.clear();}
  };
}
