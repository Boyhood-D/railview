// Runs before the first paint, so a chosen theme never flashes.
(()=>{
  const system=matchMedia('(prefers-color-scheme: dark)');
  const read=()=>{try{const choice=localStorage.getItem('railview-theme');return ['light','dark'].includes(choice)?choice:'auto';}catch{return 'auto';}};
  function apply(){
    const choice=(window.railviewTheme?.read??read)(),theme=choice==='auto'?system.matches?'dark':'light':choice;
    document.documentElement.dataset.theme=theme;
    document.querySelector('meta[name=theme-color]').content=theme==='dark'?'#11161a':'#e0e7eb';
    dispatchEvent(new Event('themechange'));
  }
  system.addEventListener('change',apply);
  function transition(change){
    if(document.hidden||document.documentElement.dataset.motion==='reduced'||!document.startViewTransition||!window.CSS?.supports?.('selector(::view-transition-new(root))'))return change();
    let applied=false;
    const once=()=>{if(!applied){applied=true;change();}};
    try{document.startViewTransition(once).ready.catch(once);}catch{once();}
  }
  window.railviewTheme={read,transition,choose(choice){try{localStorage.setItem('railview-theme',choice);}catch{}window.railviewTheme.read=()=>choice;
    transition(apply);}};
  apply();
  // The other settings: only these values count, whatever the storage holds.
  const access=['0','5','10','15','20','30'],hours=Array.from({length:20},(_,i)=>String(i+4));
  const choices={outward:access,inward:access,returnHour:['12',...hours.filter(h=>h!=='12')],notice:['2','1','5','10'],platformSound:['off','on'],
    ...Object.fromEntries(Array.from({length:7},(_,i)=>['weekday'+i,['on','off']])),text:['normal','large','larger'],start:['home','plan','favourites'],margin:['0','3','6'],changes:['any','1','0'],awake:['off','on'],chime:['on','off'],opening:['on','off'],motion:['unasked','full','reduced'],lang:['auto','fr','de','it','en']};
  const settings=Object.fromEntries(Object.entries(choices).map(([name,values])=>[name,values[0]]));
// What another tab has chosen since counts too, so this one never puts an old choice back.
  const recall=()=>{try{const raw=localStorage.getItem('railview-settings'),kept=raw?.length<=4096?JSON.parse(raw):null;for(const name in choices)if(choices[name].includes(kept?.[name]))settings[name]=kept[name];}catch{}};
  recall();
  // The movements are the same on every device, until someone reduces them. A device that asks for fewer gets the question.
  const size=()=>{const {dataset}=document.documentElement;dataset.text=settings.text;dataset.motion=settings.motion==='reduced'?'reduced':'full';};
  // Until someone chooses, the language is the first one of the device that the page speaks.
  const language=()=>settings.lang!=='auto'?settings.lang:(navigator.languages??[navigator.language]).map(name=>String(name).toLowerCase().replace(/^gsw/,'de').slice(0,2)).find(name=>choices.lang.includes(name))??'en';
  window.railviewSettings={language,recall(){recall();size();},values:name=>choices[name].slice(),get:name=>settings[name],set(name,value){
    if(!choices[name]?.includes(value))return;
    recall();settings[name]=value;size();
    try{localStorage.setItem('railview-settings',JSON.stringify(settings));}catch{}
  }};
  size();
  // The page is written in French: in another language, its panel waits for its words.
  if(language()!=='fr'){document.documentElement.classList.add('translating');addEventListener('load',()=>document.documentElement.classList.remove('translating'));}
  // The opening animation hides the page only while scripts run, and never for more than a few seconds.
  const root=document.documentElement;
  if(settings.opening==='on')root.classList.add('opening');
  // A page prepared in advance or opened in a background tab waits to be seen before it starts.
  window.railviewSeen=new Promise(done=>{
    const seen=()=>{
      if(document.visibilityState!=='visible')return;
      document.removeEventListener('visibilitychange',seen);
      const waited=root.classList.contains('unseen');
      root.classList.remove('unseen');setTimeout(()=>root.classList.remove('opening'),12000);
      done(waited?performance.now():null);
    };
    if(document.visibilityState!=='visible')root.classList.add('unseen');
    document.addEventListener('visibilitychange',seen);seen();
  });
})();
