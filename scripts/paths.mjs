// Joins consecutive stops through the federal rail network, at build time.
// A path is stored as references to network lines, so that it costs a few bytes instead of a polyline.
const CELL=200,NODE_GAP=130,SX=.685; // Units: millionths of a degree, longitude scaled to latitude.
export const gap=(ax,ay,bx,by)=>Math.hypot((ax-bx)*SX,ay-by);

export function railGraph(lines){ // lines: [{points:[lon,lat,...],start,end,startNumber,endNumber}]
  const cells=new Map(),official=new Map(),stationNodes=new Map(),edges=[];
  const near=(x,y)=>{
    const cx=Math.floor(x/CELL),cy=Math.floor(y/CELL);
    for(let i=cx-1;i<=cx+1;i++)for(let j=cy-1;j<=cy+1;j++)
      for(const node of cells.get(i+':'+j)??[])if(gap(node.x,node.y,x,y)<=NODE_GAP)return node;
    const node={x,y,edges:[]},key=cx+':'+cy;
    if(!cells.has(key))cells.set(key,[]);
    cells.get(key).push(node);
    return node;
  };
  const nodeOf=(x,y,id,number)=>{
    let node=official.get(id);
    if(node)return node;
    node=near(x,y);official.set(id,node);
    if(number>=8500000&&number<8600000){
      if(!stationNodes.has(number))stationNodes.set(number,new Set());
      stationNodes.get(number).add(node);
    }
    return node;
  };
  lines.forEach(({points,start,end,startNumber,endNumber},index)=>{
    const along=[0];
    for(let i=2;i<points.length;i+=2)along.push(along.at(-1)+gap(points[i-2],points[i-1],points[i],points[i+1]));
    const box=[Infinity,Infinity,-Infinity,-Infinity];
    for(let i=0;i<points.length;i+=2){
      box[0]=Math.min(box[0],points[i]);box[1]=Math.min(box[1],points[i+1]);
      box[2]=Math.max(box[2],points[i]);box[3]=Math.max(box[3],points[i+1]);
    }
    const edge={index,points,box,along,length:along.at(-1),a:nodeOf(points[0],points[1],start,startNumber),b:nodeOf(points.at(-2),points.at(-1),end,endNumber)};
    if(!edge.length)return;
    edge.a.edges.push(edge);edge.b.edges.push(edge);edges.push(edge);
  });
  return {edges,stationNodes};
}
// Possible positions of a stop on the network, best first: {edge, along, x, y, gap}.
// The official node of the station comes first, then the nearest point of every line within about 550 m.
export function attach({edges,stationNodes},x,y,number){
  const named=[],near=[];
  for(const node of stationNodes.get(number)??[]){
    const distance=gap(node.x,node.y,x,y);
    if(distance<6000)for(const edge of node.edges)named.push({edge,along:edge.a===node?0:edge.length,node,x:node.x,y:node.y,gap:distance});
  }
  for(const edge of edges){
    const [west,south,east,north]=edge.box;
    if(x<west-8000||x>east+8000||y<south-5000||y>north+5000)continue;
    const p=edge.points;
    let best=5000,found=null;
    for(let i=2;i<p.length;i+=2){
      const dx=(p[i]-p[i-2])*SX,dy=p[i+1]-p[i-1],square=dx*dx+dy*dy;
      if(!square)continue;
      const t=Math.max(0,Math.min(1,((x-p[i-2])*SX*dx+(y-p[i-1])*dy)/square));
      const px=p[i-2]+(p[i]-p[i-2])*t,py=p[i-1]+(p[i+1]-p[i-1])*t,distance=gap(x,y,px,py);
      if(distance<best){best=distance;found={edge,along:edge.along[i/2-1]+Math.sqrt(square)*t,x:px,y:py,gap:distance};}
    }
    if(found)near.push(found);
  }
  const order=(a,b)=>a.gap-b.gap;
  // One entry per official node is enough: every line of a node shares its position.
  const nodes=new Set();
  return [...named.sort(order).filter(c=>!nodes.has(c.node)&&nodes.add(c.node)),...near.sort(order)].slice(0,12);
}
// Best path between two stops, or null. Other positions are only tried when the first pair gives nothing credible.
export function route(from,to){
  if(!from.length||!to.length)return null;
  const credible=(path,a,b)=>path&&path.length<=2*gap(a.x,a.y,b.x,b.y)+1000;
  const first=connect(from[0],to[0]);
  if(credible(first,from[0],to[0]))return {...first,origin:from[0],target:to[0]};
  let best=first&&{...first,origin:from[0],target:to[0]},score=first?first.length+3*(from[0].gap+to[0].gap):Infinity;
  for(const a of from)for(const b of to){
    const walk=3*(a.gap+b.gap);
    if(walk+gap(a.x,a.y,b.x,b.y)>=score)continue;
    const path=connect(a,b);
    if(path&&path.length+walk<score){score=path.length+walk;best={...path,origin:a,target:b};}
  }
  return best;
}
// Shortest path (A*). Returns {steps:[edge index, negative (~index) when travelled backwards], from, to, length}.
// from/to: distance along the first/last line where the path starts/ends.
export function connect(origin,target){
  if(origin.edge===target.edge)
    return {steps:[origin.along<=target.along?origin.edge.index:~origin.edge.index],from:origin.along,to:target.along,length:Math.abs(origin.along-target.along)};
  const cost=new Map(),parents=new Map(),heap=[];
  const swap=(i,j)=>{[heap[i],heap[j]]=[heap[j],heap[i]];};
  const push=(node,value)=>{
    cost.set(node,value);
    heap.push([value+gap(node.x,node.y,target.x,target.y),node,value]);
    for(let i=heap.length-1;i;){const up=(i-1)>>1;if(heap[up][0]<=heap[i][0])break;swap(i,up);i=up;}
  };
  const pop=()=>{
    const top=heap[0],last=heap.pop();
    if(heap.length){
      heap[0]=last;
      for(let i=0;;){
        let low=i;
        for(const child of [2*i+1,2*i+2])if(child<heap.length&&heap[child][0]<heap[low][0])low=child;
        if(low===i)break;
        swap(i,low);i=low;
      }
    }
    return top;
  };
  push(origin.edge.a,origin.along);
  if(origin.edge.b!==origin.edge.a||origin.edge.length-origin.along<origin.along)push(origin.edge.b,origin.edge.length-origin.along);
  let best=gap(origin.x,origin.y,target.x,target.y)*4+35000,found=null,arrival;
  while(heap.length){
    const [score,node,value]=pop();
    if(score>best+250)break;
    if(value>cost.get(node))continue;
    if(node===target.edge.a&&value+target.along<best){found=node;best=value+target.along;arrival=target.edge.index;}
    if(node===target.edge.b&&value+target.edge.length-target.along<best){found=node;best=value+target.edge.length-target.along;arrival=~target.edge.index;}
    for(const edge of node.edges){
      const next=edge.a===node?edge.b:edge.a,distance=value+edge.length;
      if(distance>=best||cost.get(next)<=distance)continue;
      parents.set(next,[node,edge]);push(next,distance);
    }
  }
  if(!found)return null;
  const middle=[];
  let root=found;
  for(let step;(step=parents.get(root));root=step[0])middle.push(step[1].a===step[0]?step[1].index:~step[1].index);
  const steps=[root===origin.edge.b?origin.edge.index:~origin.edge.index,...middle.reverse(),arrival];
  return {steps,from:origin.along,to:target.along,length:best};
}
// {paths:[[start, end, line, ...]], pairs:[station delta, station, path, ...]}: start and end are shares of the
// first and last line in hundred-thousandths, and a negative line (~index) is travelled backwards.
export function buildPaths(stations,trips,lines){
  const graph=railGraph(lines),lengths=new Map(graph.edges.map(edge=>[edge.index,edge.length]));
  const places=stations.map(({number,row})=>attach(graph,row[1],row[2],number)),shortest=new Map();
  for(const {4:calls} of trips)for(let i=3;i<calls.length;i+=3)if(calls[i]!==calls[i-3]){
    const key=calls[i-3]*65536+calls[i],time=calls[i+1]-calls[i-1];
    if(!(shortest.get(key)<=time))shortest.set(key,time);
  }
  const paths=[],known=new Map(),pairs=[];
  let previous=0;
  for(const [key,time] of [...shortest].sort((a,b)=>a[0]-b[0])){
    const a=Math.floor(key/65536),b=key%65536,path=route(places[a],places[b]);
    if(!path||path.length<1)continue;
    const straight=gap(path.origin.x,path.origin.y,path.target.x,path.target.y);
    // A long way round at an impossible speed means that the network has a gap: the train then moves in a straight line.
    if(path.length>2.5*straight&&path.length*.111/Math.max(time,60)*3.6>160)continue;
    const share=(distance,step)=>Math.round(distance/lengths.get(step<0?~step:step)*1e5);
    const row=[share(path.from,path.steps[0]),share(path.to,path.steps.at(-1)),...path.steps],text=row.join();
    if(!known.has(text)){known.set(text,paths.length);paths.push(row);}
    pairs.push(a-previous,b,known.get(text));previous=a;
  }
  return {paths,pairs,matched:pairs.length/3,total:shortest.size};
}
