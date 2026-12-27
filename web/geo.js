// Coordinates are millionths of a degree. Latitudes are stretched to Web Mercator once, so that
// the map is a plain scale and matches the satellite tiles.
export function mercator(latitude){
  return Math.log(Math.tan(Math.PI/4+latitude*Math.PI/360e6))*180e6/Math.PI;
}
const BAND=5000;
export function createBorder(rings){
  const bands=new Map();
  for(const ring of rings)for(let i=0;i<ring.length;i+=2){
    const j=(i+2)%ring.length,a=ring[i],b=ring[i+1],c=ring[j],d=ring[j+1];
    if(b===d)continue;
    for(let k=Math.floor(Math.min(b,d)/BAND);k<=Math.floor(Math.max(b,d)/BAND);k++){
      if(!bands.has(k))bands.set(k,[]);
      bands.get(k).push([a,b,c,d]);
    }
  }
  return bands;
}
export function inside(bands,x,y){
  let result=false;
  for(const [a,b,c,d] of bands.get(Math.floor(y/BAND))??[])
    if((b>y)!==(d>y)&&x<a+(c-a)*(y-b)/(d-b))result=!result;
  return result;
}
