// Apply the saved theme before loading styles to avoid a flash on first paint.
globalThis.ezadtTheme=(()=>{
  const systemTheme=window.matchMedia('(prefers-color-scheme: dark)')
  const themeKey='ezadt.theme'
  let preference='system'
  try{
    const saved=localStorage.getItem(themeKey)
    if(saved==='light'||saved==='dark')preference=saved
  }catch{}
  function applyTheme(){
    document.documentElement.dataset.theme=preference==='system'?(systemTheme.matches?'dark':'light'):preference
  }
  applyTheme()

  function set(next){
    preference=next
    try{
      if(next==='system')localStorage.removeItem(themeKey)
      else localStorage.setItem(themeKey,next)
    }catch{}
    applyTheme()
  }
  function observe(onChange){
    systemTheme.addEventListener('change',()=>{
      if(preference==='system'){
        applyTheme()
        onChange()
      }
    })
  }
  return {set,observe,get preference(){return preference}}
})()
