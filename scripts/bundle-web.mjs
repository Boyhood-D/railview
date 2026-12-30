// Puts the page, its scripts and its data in one HTML file that opens without a server.
import {createHash} from 'node:crypto';
import {readFileSync,readdirSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
const [directory,output]=process.argv.slice(2);
if(!output)throw Error('Usage: node scripts/bundle-web.mjs web RailView.html');
// Match the browser's newline handling before stripping imports and hashing inline blocks.
const load=file=>readFileSync(join(directory,file),'utf8').replaceAll('\r\n','\n');
function swap(text,from,to){
  if(text.split(from).length!==2)throw Error('Expected exactly once: '+from);
  return text.replace(from,()=>to);
}
// Modules are joined in dependency order. A name declared twice would be a syntax error, which the tests catch.
const order=[],seen=new Set();
(function visit(file){
  if(seen.has(file))return;
  seen.add(file);
  // The modules end up in one script, where a renamed import would point to nothing.
  if(/^import \{[^}]* as /m.test(load(file)))throw new Error(file+': renamed imports are not supported');
  for(const [,name] of load(file).matchAll(/^import .* from '\.\/([^']+)';$/gm))visit(name);
  order.push(file);
})('app.js');
const scoped=['map.js','ground.js','motion.js','strain.js','lang.js','words.js','alerts.js','slides.js','nation.js','sectors.js','waiting.js','pointer.js','sheet.js','app.js','live.js','art.js','liveries.js','journeys.js','pages.js','formation.js','coaches.js'];
const joined=order.map(file=>{
  const body=load(file).replace(/^import .*;\n/gm,'').replace(/^export /gm,'');
  // These files keep private helpers with the same short names.
  if(!scoped.includes(file)||file==='app.js')return body;
  const names=[...load(file).matchAll(/^export (?:const|(?:async )?function) (\w+)/gm)].map(match=>match[1]);
  return 'const {'+names+'}=(()=>{\n'+body+'return {'+names+'};\n})();';
}).join('\n');
const files=Object.fromEntries(readdirSync(join(directory,'data')).map(name=>[name,readFileSync(join(directory,'data',name)).toString('base64')]));
const script='const embedded = '+JSON.stringify(files)+';\n'+swap(joined,
  "await fetch('data/'+path,{cache:cacheMode,signal:AbortSignal.timeout(120000)})",
  'new Response(Uint8Array.from(atob(embedded[path]),c=>c.charCodeAt(0)))');
const icon='data:image/svg+xml;base64,'+readFileSync(join(directory,'icons/icon.svg')).toString('base64');
let html=load('index.html').replace(/<link rel="(?:manifest|apple-touch-icon|modulepreload)"[^>]*>\n?/g,'');
html=swap(html,'icons/icon.svg',icon);
html=swap(html,'<link rel="stylesheet" href="app.css">','<style>'+load('app.css')+'</style>');
html=swap(html,'<script src="theme.js"></script>','<script>'+load('theme.js')+'</script>');
html=swap(html,'<script type="module" src="app.js"></script>','<script type="module">'+script.replaceAll('</script','<\\/script')+'</script>');
// The page keeps a strict policy: only its own script and style blocks, known by their hash, may run.
const hashes=tag=>[...html.matchAll(new RegExp('<'+tag+'(?: type="module")?>([\\s\\S]*?)</'+tag+'>','g'))]
  .map(([,body])=>"'sha256-"+createHash('sha256').update(body).digest('base64')+"'").join(' ');
html=swap(html,"script-src 'self'; style-src 'self'; img-src 'self'",`script-src ${hashes('script')}; style-src ${hashes('style')}; img-src data:`);
html=swap(html,"connect-src 'self' https","connect-src https");
html=swap(html," manifest-src 'self';",'');
writeFileSync(output,html);
