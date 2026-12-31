// Draws the coaches of a train: class, equipment and expected crowding, one button for each coach.
import {$,button,fill,icon,make,text} from './dom.js';
import {many,say} from './lang.js';

// A coach is [class, seats in first, seats in second, wheelchair spaces, bikes, restaurant, toilet, family, business, metres, quiet].
// Class: 0 none, 1, 2 or 3 for both. Bikes: 0 none, 1 places. Toilet: 0 none, 1 toilet, 2 step-free toilet, -1 not published.
const paths={
  food:'M7 4v6a2 2 0 0 0 4 0V4M9 4v16M16 20V4c-2 1.5-3 4-3 7h3',
  bike:'M6 13.500a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7M18 13.500a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7M6 17l4-8h6l2 8M10 9l3 8 3-8M8.5 9h3M16 9l-.8-3H17',
  wheelchair:'M10 4.500a1.5 1.5 0 1 0 .1 0M10 8.500V14h5l2.5 5.500M10 11h4M8 11.500a4.7 4.7 0 1 0 6 6.5',
  family:'M8 5a1.8 1.8 0 1 0 .1 0M5 20v-8.500a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2V20M16.5 10a1.5 1.5 0 1 0 .1 0M14 20v-4.500a1.5 1.5 0 0 1 1.5-1.500h2a1.5 1.5 0 0 1 1.5 1.500V20',
  business:'M4 8h16v11H4zM9 8V5h6v3M4 13h16'
};
export const loads=level=>[()=>'',()=>say('faible'),()=>say('moyenne'),()=>say('forte')][level]();
const classOf=type=>[()=>say('Sans places assises'),()=>say('1re classe'),()=>say('2e classe'),()=>say('1re et 2e classe')][type]();
function facts([type,first,second,wheelchair,bikes,food,toilet,family,business,,quiet]){
  const seats=first+second;
  return [seats?many('{0} place assise','{0} places assises',seats):'',food?say('restaurant'):'',wheelchair<0?say('places pour fauteuil roulant'):wheelchair?many('{0} place pour fauteuil roulant','{0} places pour fauteuil roulant',wheelchair):'',bikes?say('places vélo'):'',
    toilet===2?say('toilettes accessibles'):toilet===1?say('toilettes'):'',family?say('espace famille'):'',business?say('zone Business'):'',quiet?say('zone silence'):''].filter(Boolean);
}
function people(level){
  const row=make('span','people level-'+level);row.setAttribute('aria-hidden','true');
  for(let n=1;n<=3;n++){const one=make('i',n<=level?'on':'');row.append(one);}
  return row;
}
const loadOf=(type,crowd)=>type===3?Math.max(...crowd):type?crowd[type-1]:0;

let chosen=null;
// `state`: {key, units: [{coaches, until, since}] or null, crowd: [first, second] or null, from, to, year, planned}
// With `today`, each unit also has places: the number, the sector and the state of each coach, at the station `place`.
export function drawCoaches(state,redraw){
  const {key,units,crowd,from,to}=state,block=$('formation');
  block.hidden=!units&&!crowd?.some(Boolean);
  if(block.hidden)return;
  if(chosen?.key!==key)chosen=null;
  const all=units?.flatMap((unit,u)=>unit.coaches.map((coach,c)=>({coach,unit,u,c,id:u+'-'+c,...unit.places?.[c]})))??[],load=crowd??[0,0];
  $('crowd').hidden=!load.some(Boolean);
  if(load.some(Boolean)){
    text($('crowd-where'),to?say('Affluence prévue {de 0} à {1}',from,to):say('Affluence prévue'));
    fill($('crowd-list'),[0,1].filter(n=>load[n]),n=>n,n=>({signature:load[n],build:()=>[make('span','',n?say('2e classe'):say('1re classe')),people(load[n]),make('b','',loads(load[n]))]}));
  }
  $('coaches-block').hidden=!all.length;
  if(!all.length)return;
  // Closed coaches are drawn, but nobody can sit in them: they do not count.
  const used=all.some(({closed})=>!closed)?all.filter(({closed})=>!closed):all,sets=new Set(used.map(({u})=>u)).size;
  const seats=used.reduce((sum,{coach})=>sum+coach[1]+coach[2],0),length=used.every(({coach})=>coach[9])?Math.round(used.reduce((sum,{coach})=>sum+coach[9],0)/10)*10:0;
  text($('coaches-title'),many('{0} wagon','{0} wagons',used.length));
  text($('coaches-about'),[sets>1?say('{0} rames',sets):'',used.every(({coach})=>coach[1]+coach[2]||coach[5]||!coach[0])&&seats?many('{0} place assise','{0} places assises',seats):'',length?say('environ {0} m',length):''].filter(Boolean).join(', '));
  const lettered=all.some(({sector})=>sector),titleOf=({id,number})=>say('Wagon {0}',number||all.findIndex(o=>o.id===id)+1);
  $('coaches-where').hidden=!lettered;text($('coaches-where'),lettered?say('Secteurs du quai à {0}',state.place):'');
  fill($('coaches'),all,({id})=>key+id,({coach,unit,u,c,id,number,sector,closed})=>{
    const [type,,,wheelchair,bikes,food,toilet,family,business]=coach,level=loadOf(type,load),on=chosen?.id===id;
    const signs=[food&&type&&'food',wheelchair&&'wheelchair',bikes&&'bike',family&&'family',business&&'business'].filter(Boolean),front=c===0,back=c===unit.coaches.length-1;
    return {signature:[level,on,lettered,number,sector,closed,JSON.stringify(coach)].join(),build:()=>{
      const row=button('coach class-'+type+(front?' first':'')+(back?' last':'')+(front&&u?' apart':'')+(closed&&type?' closed':''),[
        ...(lettered?[make('span','sector',sector||'\u00a0')]:[]),
        make('span','box',type?[make('b','',['','1','2','1/2'][type]),people(level)]:[icon(paths.food)]),
        make('span','signs',[...signs.map(name=>icon(paths[name])),...(toilet>0?[make('em','','WC')]:[])]),
        ...(number?[make('span','number',String(number))]:[])
      ],()=>{chosen=on?null:{key,id};redraw();});
      row.setAttribute('aria-pressed',on);row.setAttribute('aria-label',titleOf({id,number})+', '+[sector?say('secteur {0}',sector):'',closed?say('fermé'):'',classOf(type),...facts(coach),level?say('affluence {0}',loads(level)):''].filter(Boolean).join(', '));
      return row;
    }};
  });
  const pick=all.find(({id})=>id===chosen?.id);
  text($('coach-facts'),pick?[...(state.today?[titleOf(pick),pick.sector?say('secteur {0}',pick.sector):'',pick.closed?say('fermé'):'']:[]),classOf(pick.coach[0]),...facts(pick.coach)].filter(Boolean).join(', ')+'.':say('Touchez un wagon pour voir ses places et ses équipements.'));
  const parts=units.map((unit,u)=>!unit.until?'':units.length>1?say('Rame {0} jusqu’à {1}',u+1,unit.until):say('Ces wagons jusqu’à {0}',unit.until)).concat(state.later?say('D’autres wagons dès {0}',state.later):'').filter(Boolean);
  const silent=all.some(({coach})=>coach[6]<0&&coach[0]),known=units.find(unit=>unit.toilets)?.toilets;
  text($('coaches-note'),[parts.length?parts.join('. ')+'.':'',state.today?say('Composition du jour, sauf changement de dernière minute : l’écran du quai fait foi.'):(state.planned?say('Composition prévue par les CFF.'):say('Composition habituelle (CFF, horaire {0}).',state.year))+' '+say('Le sens et l’ordre peuvent changer.'),load.some(Boolean)?say('Affluence prévue par classe, sans détail par wagon.'):'',silent?(known?say('Toilettes : {0} par rame, dont une accessible ; leur wagon n’est pas publié.',known):say('Toilettes : emplacement non publié pour certains wagons.')):''].filter(Boolean).join(' '));
}
