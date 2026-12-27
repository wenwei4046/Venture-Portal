export const APPEARANCE_KEY = "rv-appearance";
/** The last look drawn, for the loading frame, which has no sub-department to ask. */
export const LOOK_KEY = "rv-look";

export const DARK = "(prefers-color-scheme: dark)";

/** Run before the first paint by the app's layout: the kept mode, and the kept look for the loading frame. */
export const LOOK_BOOT = `(function(){try{var d=document.documentElement,a=localStorage.getItem('${APPEARANCE_KEY}');d.setAttribute('data-rv-mode',a==='dark'||a==='light'?a:matchMedia('${DARK}').matches?'dark':'light');if(localStorage.getItem('${LOOK_KEY}')==='ir')d.setAttribute('data-rv-look','ir')}catch(e){}})()`;
