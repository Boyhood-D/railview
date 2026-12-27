// Runs before the first paint, so a chosen theme never flashes.
(()=>{
  const system=matchMedia('(prefers-color-scheme: dark)');
  const read=()=>{try{return localStorage.getItem('railview-theme')||'auto';}catch{return 'auto';}};
  function apply(){
    const choice=(window.railviewTheme?.read??read)(),theme=choice==='auto'?system.matches?'dark':'light':choice;
    document.documentElement.dataset.theme=theme;
    document.querySelector('meta[name=theme-color]').content=theme==='dark'?'#10191f':'#dfe7ea';
    dispatchEvent(new Event('themechange'));
  }
  system.addEventListener('change',apply);
  window.railviewTheme={read,choose(choice){try{localStorage.setItem('railview-theme',choice);}catch{}window.railviewTheme.read=()=>choice;apply();}};
  apply();
})();
