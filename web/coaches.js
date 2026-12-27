// Draws the coaches of a train: class, equipment and expected crowding, one button for each coach.
import {$,button,fill,fromPlace,icon,make,text} from './dom.js';

// A coach is [class, seats in first, seats in second, wheelchair spaces, bikes, restaurant, toilet, family, business, metres, quiet].
// Class: 0 none, 1, 2 or 3 for both. Bikes: 0 none, 1 places. Toilet: 0 none, 1 toilet, 2 step-free toilet, -1 not published.
const paths={
  food:'M7 4v6a2 2 0 0 0 4 0V4M9 4v16M16 20V4c-2 1.5-3 4-3 7h3',
  bike:'M6 13.500a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7M18 13.500a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7M6 17l4-8h6l2 8M10 9l3 8 3-8M8.5 9h3M16 9l-.8-3H17',
  wheelchair:'M10 4.500a1.5 1.5 0 1 0 .1 0M10 8.500V14h5l2.5 5.500M10 11h4M8 11.500a4.7 4.7 0 1 0 6 6.5',
  family:'M8 5a1.8 1.8 0 1 0 .1 0M5 20v-8.500a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2V20M16.5 10a1.5 1.5 0 1 0 .1 0M14 20v-4.500a1.5 1.5 0 0 1 1.5-1.500h2a1.5 1.5 0 0 1 1.5 1.500V20',
  business:'M4 8h16v11H4zM9 8V5h6v3M4 13h16'
};
const words=['','faible','moyenne','forte'],plural=(n,word)=>n+' '+word+(n>1?'s':'');
const classOf=type=>['Sans places assises','1re classe','2e classe','1re et 2e classe'][type];
function facts([type,first,second,wheelchair,bikes,food,toilet,family,business,,quiet]){
  const seats=first+second;
  return [seats?seats+(seats>1?' places assises':' place assise'):'',food?'restaurant':'',wheelchair?plural(wheelchair,'place')+' pour fauteuil roulant':'',bikes?'places vélo':'',
    toilet===2?'toilettes accessibles':toilet===1?'toilettes':'',family?'espace famille':'',business?'zone Business':'',quiet?'zone silence':''].filter(Boolean);
}
function people(level){
  const row=make('span','people level-'+level);row.setAttribute('aria-hidden','true');
  for(let n=1;n<=3;n++){const one=make('i',n<=level?'on':'');row.append(one);}
  return row;
}
const loadOf=(type,crowd)=>type===3?Math.max(...crowd):type?crowd[type-1]:0;

let chosen=null;
// `state`: {key, units: [{coaches, until, since}] or null, crowd: [first, second] or null, from, to, year, planned}
export function drawCoaches(state,redraw){
  const {key,units,crowd,from,to}=state,block=$('formation');
  block.hidden=!units&&!crowd?.some(Boolean);
  if(block.hidden)return;
  if(chosen?.key!==key)chosen=null;
  const all=units?.flatMap((unit,u)=>unit.coaches.map((coach,c)=>({coach,unit,u,c,id:u+'-'+c})))??[],load=crowd??[0,0];
  $('crowd').hidden=!load.some(Boolean);
  if(load.some(Boolean)){
    text($('crowd-where'),'Affluence prévue'+(to?' '+fromPlace(from)+' à '+to:''));
    fill($('crowd-list'),[0,1].filter(n=>load[n]),n=>n,n=>({signature:load[n],build:()=>[make('span','',(n?'2e':'1re')+' classe'),people(load[n]),make('b','',words[load[n]])]}));
  }
  $('coaches-block').hidden=!all.length;
  if(!all.length)return;
  const seats=all.reduce((sum,{coach})=>sum+coach[1]+coach[2],0),length=Math.round(all.reduce((sum,{coach})=>sum+coach[9],0)/10)*10;
  text($('coaches-title'),plural(all.length,'wagon'));
  text($('coaches-about'),[units.length>1?units.length+' rames':'',all.every(({coach})=>coach[1]+coach[2]||coach[5]||!coach[0])&&seats?seats+' places assises':'',length?'environ '+length+'\u00a0m':''].filter(Boolean).join(', '));
  fill($('coaches'),all,({id})=>key+id,({coach,unit,u,c,id})=>{
    const [type,,,wheelchair,bikes,food,toilet,family,business]=coach,level=loadOf(type,load),on=chosen?.id===id;
    const signs=[food&&type&&'food',wheelchair&&'wheelchair',bikes&&'bike',family&&'family',business&&'business'].filter(Boolean),front=c===0,back=c===unit.coaches.length-1;
    return {signature:[level,on,JSON.stringify(coach)].join(),build:()=>{
      const row=button('coach class-'+type+(front?' first':'')+(back?' last':'')+(front&&u?' apart':''),[
        make('span','box',type?[make('b','',['','1','2','1/2'][type]),people(level)]:[icon(paths.food)]),
        make('span','signs',[...signs.map(name=>icon(paths[name])),...(toilet>0?[make('em','','WC')]:[])])
      ],()=>{chosen=on?null:{key,id};redraw();});
      row.setAttribute('aria-pressed',on);row.setAttribute('aria-label','Wagon '+(all.findIndex(o=>o.id===id)+1)+', '+[classOf(type),...facts(coach),level?'affluence '+words[level]:''].filter(Boolean).join(', '));
      return row;
    }};
  });
  const pick=all.find(({id})=>id===chosen?.id);
  text($('coach-facts'),pick?[classOf(pick.coach[0]),...facts(pick.coach)].join(', ')+'.':'Touchez un wagon pour voir ses places et ses équipements.');
  const parts=units.map((unit,u)=>unit.until?(units.length>1?'Rame '+(u+1):'Ces wagons')+' jusqu’à '+unit.until:'').concat(state.later?'D’autres wagons dès '+state.later:'').filter(Boolean);
  const silent=all.some(({coach})=>coach[6]<0&&coach[0]),known=units.find(unit=>unit.toilets)?.toilets;
  text($('coaches-note'),[parts.length?parts.join('. ')+'.':'',(state.planned?'Composition prévue par les CFF.':'Composition habituelle (CFF, horaire '+state.year+').')+' Le sens et l’ordre peuvent changer.',load.some(Boolean)?'L’affluence est prévue par classe, pas par wagon.':'',silent?(known?'Toilettes\u00a0: '+known+' par rame, dont une accessible\u00a0; leur wagon n’est pas publié.':'Toilettes\u00a0: emplacement non publié pour certains wagons.'):''].filter(Boolean).join(' '));
}
