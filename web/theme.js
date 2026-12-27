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
  // The opening animation hides the page only while scripts run, and never for more than a few seconds.
  const root=document.documentElement;
  root.classList.add('opening');
  setTimeout(()=>root.classList.remove('opening'),12000);
})();
