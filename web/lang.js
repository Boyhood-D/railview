// The language of the page: French as written in the code and in index.html, or what words.js says for the same sentence.
import {words} from './words.js';

const languages=['fr','de','it','en'],locales=['fr-CH','de-CH','it-CH','en-GB'];
let at=0,table=new Map();
export const language=()=>languages[at];
export const locale=()=>locales[at];
// "de Berne", "d’Olten".
const fromPlace=name=>(/^[aeiouyàâäéèêîïôöûü]/i.test(name)?'d’':'de ')+name;
// A sentence with its values in place of {0}, {1}… In French, {de 0} also joins "de" to the name.
export function say(sentence,...values){
  const found=at?table.get(sentence.replaceAll('\u00a0',' '))??sentence:sentence;
  return values.length?found.replace(/\{(de )?(\d)\}/g,(_,de,n)=>de?fromPlace(values[n]):values[n]):found;
}
export function journeyLimits(margin,changes){
  const time=margin==='0'?'':'+'+say('{0} min',margin);
  const limit=changes==='any'?'':changes==='0'?say('Direct'):say('1 au plus');
  return [time,limit].filter(Boolean).join(', ')||say('Standard');
}
// One thing or several: French counts zero with one, the others with several.
export const many=(one,several,n,...more)=>say((at?n===1:n<2)?one:several,n,...more);

// The texts that index.html holds, found once, with what was last written there: a text that a page has changed since is its own.
let places=null;
function find(){
  places=[];
  const walk=document.createTreeWalker(document.body,NodeFilter.SHOW_ELEMENT|NodeFilter.SHOW_TEXT,node=>/^(svg|script|time)$/i.test(node.nodeName)||node.id==='intro'?NodeFilter.FILTER_REJECT:NodeFilter.FILTER_ACCEPT);
  while(walk.nextNode()){
    const node=walk.currentNode;
    if(node.nodeType===3){if(/\p{L}/u.test(node.data))places.push({node,source:node.data,now:node.data});}
    else for(const name of ['aria-label','title','placeholder'])if(node.hasAttribute(name))places.push({node,name,source:node.getAttribute(name),now:node.getAttribute(name)});
  }
}
export function setLanguage(code){
  at=Math.max(0,languages.indexOf(code));table=new Map(at?words.map(row=>[row[0],row[at].replace(/(\d|\}) (min|h|m)(?![\p{L}])/gu,'$1\u00a0$2').replace(/(Gleis|[Bb]inario|[Pp]latform) \{/g,'$1\u00a0{')]):[]);
  if(!places)find();
  for(const place of places){
    const {node,name,source}=place,old=name?node.getAttribute(name):node.data;
    if(old!==place.now)continue;
    place.now=source.replace(source.trim(),say(source.trim()));
    if(old!==place.now){if(name)node.setAttribute(name,place.now);else node.data=place.now;}
  }
  const root=document.documentElement;root.lang=code;document.title=say('RailView : carte des trains en Suisse');
  for(const time of document.querySelectorAll('.version time'))time.textContent=new Intl.DateTimeFormat(locale(),{dateStyle:'long',timeZone:'UTC'}).format(new Date(time.dateTime));
  root.classList.remove('translating');
}
if(globalThis.document?.body)setLanguage(window.railviewSettings.language());
