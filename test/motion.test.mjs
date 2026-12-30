import test from 'node:test';
import assert from 'node:assert/strict';
import {arrive,count,dismisses,glide,pour,settle,slideThumb,onScreen} from '../web/motion.js';

test('toast dismissal needs a horizontal swipe in either direction',()=>{
  assert.equal(dismisses(59,0,200),false);
  assert.equal(dismisses(-60,15,200),true);
  assert.equal(dismisses(80,79,500),true);
  assert.equal(dismisses(90,-100,200),false);
});

function scene(t){
  const root={dataset:{}},box={top:10,left:0,right:160,bottom:50,height:40,width:160};
  Object.assign(globalThis,{document:{documentElement:root,hidden:false},innerWidth:320,innerHeight:568});
  t.after(()=>{for(const key of ['document','innerWidth','innerHeight','getComputedStyle','DOMMatrixReadOnly'])delete globalThis[key];});
  const element={isConnected:true,style:{},getBoundingClientRect:()=>box,closest:()=>null,
    animate(frames,timing){
      return this.move={frames,timing,playState:'running',finished:Promise.resolve(),cancel(){this.playState='idle';}};
    }};
  return {element,box,root};
}

test('a cancelled waiting screen exit cannot close a new visit',async t=>{
  const {element}=scene(t),tint={};
  element.classList={remove(){}};
  const closing=pour(element,tint,null,true);
  settle(element,tint);
  const opening=pour(element,tint,null);
  assert.equal(await closing,false);
  assert.equal(await opening,false);
  assert.equal(await pour(element,tint,null,true),true);
  settle(element,tint);
});

test('an instant clock update releases the previous digits without measuring',t=>{
  const {element}=scene(t);
  element.textContent='12:00';element.turning=new Map();
  element.getBoundingClientRect=()=>assert.fail('unexpected layout');
  count(element,'12:01',true);
  assert.equal(element.textContent,'12:01');
  assert.equal(element.turning,null);
});

test('entrances stop staggering after three rows and skip clipped or hidden rows',t=>{
  const {element,box}=scene(t);
  for(const index of [0,1,2,30]){
    const move=arrive({...element},index);
    assert.equal(move.timing.delay,Math.min(index,2)*20);
    assert.equal(move.timing.duration,180);
    assert.equal(move.frames[0].transform,'translateY(6px)');
  }
  element.closest=()=>({getBoundingClientRect:()=>({top:50,bottom:220})});
  assert.equal(onScreen(element),false);
  box.bottom=51;assert.equal(onScreen(element),true);
  document.hidden=true;assert.equal(arrive(element,0),undefined);
});

test('a new entrance picks up the rendered position and reduced motion drops transforms',t=>{
  const {element,root}=scene(t),first=arrive(element,0);
  const current={opacity:'0.6',transform:'matrix(1,0,0,1,0,3)'};
  globalThis.getComputedStyle=()=>current;
  const second=glide(element,{transform:'translateX(8px)'});
  assert.equal(first.playState,'idle');assert.deepEqual(second.frames[0],current);
  root.dataset.motion='reduced';
  const fade=arrive(element,2);
  assert.equal(fade.timing.delay,0);
  assert.ok(fade.frames.every(frame=>!('transform' in frame)));
});

test('the thumb commits its final width once and starts from the current visual width',t=>{
  const {element}=scene(t);
  slideThumb(element,10,80,true);element.offsetWidth=80;
  globalThis.getComputedStyle=()=>({transform:'matrix(.75,0,0,1,40,0)'});
  globalThis.DOMMatrixReadOnly=class {constructor(){this.a=.75;this.e=40;}};
  slideThumb(element,100,120,false);
  assert.equal(element.style.width,'120px');
  assert.equal(element.move.timing.duration,180);
  assert.deepEqual(element.move.frames,[{transform:'translateX(40px) scaleX(0.5)'},{transform:'translateX(100px)'}]);
  const first=element.move;slideThumb(element,100,120,false);assert.equal(first,element.move);
  slideThumb(element,0,75,true);assert.equal(first.playState,'idle');
});
