// Runs before the first paint, so a chosen theme never flashes.
(()=>{
  const system=matchMedia('(prefers-color-scheme: dark)');
  const read=()=>{try{return localStorage.getItem('railview-theme')||'auto';}catch{return 'auto';}};
  function apply(){
    const choice=(window.railviewTheme?.read??read)(),theme=choice==='auto'?system.matches?'dark':'light':choice;
    document.documentElement.dataset.theme=theme;
    document.querySelector('meta[name=theme-color]').content=theme==='dark'?'#0b1014':'#dbe2e6';
    dispatchEvent(new Event('themechange'));
  }
  system.addEventListener('change',apply);
  window.railviewTheme={read,choose(choice){try{localStorage.setItem('railview-theme',choice);}catch{}window.railviewTheme.read=()=>choice;
    if(document.startViewTransition&&!matchMedia('(prefers-reduced-motion: reduce)').matches)document.startViewTransition(apply);else apply();}};
  apply();
  // The other settings: only these values count, whatever the storage holds.
  const choices={text:['normal','large','larger'],start:['home','plan','favourites'],margin:['0','3','6'],changes:['any','1','0'],awake:['off','on'],opening:['on','off']};
  const settings=Object.fromEntries(Object.entries(choices).map(([name,values])=>[name,values[0]]));
  try{const kept=JSON.parse(localStorage.getItem('railview-settings'));for(const name in choices)if(choices[name].includes(kept?.[name]))settings[name]=kept[name];}catch{}
  const size=()=>{document.documentElement.dataset.text=settings.text;};
  window.railviewSettings={get:name=>settings[name],set(name,value){
    if(!choices[name]?.includes(value))return;
    settings[name]=value;size();
    if(name==='opening')try{sessionStorage.removeItem('railview-opened');}catch{}
    try{localStorage.setItem('railview-settings',JSON.stringify(settings));}catch{}
  }};
  size();
  // The opening animation hides the page only while scripts run, and never for more than a few seconds.
  const root=document.documentElement;
  // A phone can load the page again by itself: the opening does not play twice within ten minutes in the same tab.
  let again=false;
  try{const age=Date.now()-(sessionStorage.getItem('railview-opened')??NaN);again=age>=0&&age<6e5;}catch{}
  if(settings.opening==='on'&&!again)root.classList.add('opening');
  // A page prepared in advance or opened in a background tab waits to be seen before it starts.
  window.railviewSeen=new Promise(done=>{
    const seen=()=>{
      if(document.visibilityState!=='visible')return;
      document.removeEventListener('visibilitychange',seen);
      if(root.classList.contains('opening'))try{sessionStorage.setItem('railview-opened',Date.now());}catch{}
      const waited=root.classList.contains('unseen');
      root.classList.remove('unseen');setTimeout(()=>root.classList.remove('opening'),12000);
      done(waited?performance.now():null);
    };
    if(document.visibilityState!=='visible')root.classList.add('unseen');
    document.addEventListener('visibilitychange',seen);seen();
  });
})();
