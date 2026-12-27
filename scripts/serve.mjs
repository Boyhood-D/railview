import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {extname,join,resolve,sep} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';

const root=fileURLToPath(new URL('../web',import.meta.url));
// The .gz files are decompressed by the page itself, so they are sent without Content-Encoding.
const types={'.html':'text/html; charset=utf-8','.css':'text/css; charset=utf-8','.js':'text/javascript; charset=utf-8',
  '.json':'application/json; charset=utf-8','.gz':'application/gzip','.svg':'image/svg+xml','.png':'image/png','.webmanifest':'application/manifest+json'};

export const site=createServer(async (request,response)=>{
  if(request.method!=='GET'&&request.method!=='HEAD'){response.writeHead(405,{Allow:'GET, HEAD'}).end();return;}
  try{
    const path=decodeURIComponent(request.url.split('?')[0]);
    const file=resolve(join(root,path.endsWith('/')?path+'index.html':path)),type=types[extname(file)];
    if(!file.startsWith(root+sep)||!type)throw Error('Not found');
    const body=await readFile(file);
    response.writeHead(200,{'Content-Type':type,'Content-Length':body.length,'Cache-Control':'no-cache','X-Content-Type-Options':'nosniff'});
    response.end(request.method==='HEAD'?undefined:body);
  }catch{response.writeHead(404).end();}
});

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  const port=Number(process.env.PORT)||4173;
  site.listen(port,'127.0.0.1',()=>console.log('RailView Switzerland is running at http://127.0.0.1:'+port));
}
