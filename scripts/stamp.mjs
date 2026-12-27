// Copies the site and adds a version to every script and style address, so that a browser never mixes
// files from two publications: node scripts/stamp.mjs web OUTPUT
import {createHash} from 'node:crypto';
import {cpSync,readFileSync,readdirSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
const [directory,output]=process.argv.slice(2);
if(!output)throw Error('Usage: node scripts/stamp.mjs web OUTPUT');
cpSync(directory,output,{recursive:true});
const files=readdirSync(output).filter(name=>/\.(js|css)$/.test(name)).sort(),hash=createHash('sha256');
for(const name of files)hash.update(readFileSync(join(output,name)));
const version='?v='+hash.digest('hex').slice(0,10);
for(const name of [...files.filter(name=>name.endsWith('.js')),'index.html']){
  const path=join(output,name),text=readFileSync(path,'utf8');
  writeFileSync(path,name==='index.html'?text.replace(/(href|src)="([\w.-]+\.(?:js|css))"/g,(_,attribute,file)=>attribute+'="'+file+version+'"')
    :text.replace(/ from '\.\/([\w.-]+)';/g,(_,file)=>" from './"+file+version+"';"));
}
