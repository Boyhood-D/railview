// Rail path between two consecutive stops, decoded on first use. Lines keep the order of the network file.
export function pathIndex({paths,pairs},lines){
  const byPair=new Map(),decoded=new Map();
  for(let i=0,a=0;i<pairs.length;i+=3){a+=pairs[i];byPair.set(a*65536+pairs[i+1],pairs[i+2]);}
  function decode([start,end,...steps]){
    const x=[],y=[],along=[0];
    const add=(px,py)=>{
      if(x.length){
        const d=Math.hypot(px-x.at(-1),py-y.at(-1));
        if(!d)return;
        along.push(along.at(-1)+d);
      }
      x.push(px);y.push(py);
    };
    steps.forEach((step,k)=>{
      const line=lines[step<0?~step:step],n=line.length/2,at=[0];
      for(let i=1;i<n;i++)at.push(at[i-1]+Math.hypot(line[2*i]-line[2*i-2],line[2*i+1]-line[2*i-1]));
      const total=at[n-1],back=step<0,from=k?(back?total:0):start/1e5*total,to=k<steps.length-1?(back?0:total):end/1e5*total;
      const point=d=>{
        let i=1;while(i<n-1&&at[i]<d)i++;
        const f=Math.max(0,Math.min(1,(d-at[i-1])/(at[i]-at[i-1]||1)));
        add(line[2*i-2]+(line[2*i]-line[2*i-2])*f,line[2*i-1]+(line[2*i+1]-line[2*i-1])*f);
      };
      if(from===to)return;
      point(from);
      for(let j=0;j<n;j++){const i=from<to?j:n-1-j;if(at[i]>Math.min(from,to)&&at[i]<Math.max(from,to))add(line[2*i],line[2*i+1]);}
      point(to);
    });
    return x.length>1?{x,y,along}:null;
  }
  return (a,b)=>{
    const id=byPair.get(a*65536+b);
    if(id===undefined)return null;
    if(!decoded.has(id))decoded.set(id,decode(paths[id]));
    return decoded.get(id);
  };
}
// Position at a share of the path: [x, y, angle on screen].
export function sample({x,y,along},share){
  const d=along.at(-1)*share;
  let low=1,high=along.length-1;
  while(low<high){const middle=(low+high)>>1;if(along[middle]<d)low=middle+1;else high=middle;}
  const dx=x[low]-x[low-1],dy=y[low]-y[low-1],f=(d-along[low-1])/(along[low]-along[low-1]||1);
  return [x[low-1]+dx*f,y[low-1]+dy*f,Math.atan2(-dy,dx)];
}
