import {readFileSync,readdirSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
const [directory, output] = process.argv.slice(2);
if(!output) throw Error('Usage: node scripts/bundle-web.mjs web RailView.html');
const load = file => readFileSync(join(directory,file),'utf8').replace(/^\uFEFF/,'');
function swap(text,from,to){
  if(text.split(from).length!==2) throw Error('Expected exactly once: '+from);
  return text.replace(from,()=>to);
}
const frozen = Object.fromEntries(readdirSync(join(directory,'data')).map(name=>[name,readFileSync(join(directory,'data',name)).toString('base64')]));
const inline = 'const embedded = '+JSON.stringify(frozen)+';\n'+swap(load('app.js'),
  "fetch('data/'+name+(name==='editions'?'.json':'.gz'))",
  "Promise.resolve(new Response(Uint8Array.from(atob(embedded[name+(name==='editions'?'.json':'.gz')]), c=>c.charCodeAt(0))))"
);
let html=swap(load('index.html'),'<link rel="stylesheet" href="app.css">','<style>'+load('app.css')+'</style>');
html=swap(html,'<script type="module" src="app.js"></script>','<script type="module">'+inline.replaceAll('</script','<\\/script')+'</script>');
writeFileSync(output,html);
