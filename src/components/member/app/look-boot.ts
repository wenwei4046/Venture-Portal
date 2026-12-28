export const APPEARANCE_KEY = "rv-appearance";
/** The last look drawn, for the loading frame, which has no sub-department to ask. */
export const LOOK_KEY = "rv-look";

export const DARK = "(prefers-color-scheme: dark)";

/** Run before the first paint by the app's layout: the kept mode, the kept look for the loading frame, and Android, whose
 *  floating glass is drawn without the blur (globals.css). */
export const LOOK_BOOT = `(function(){try{var d=document.documentElement,a=localStorage.getItem('${APPEARANCE_KEY}');d.setAttribute('data-rv-mode',a==='dark'||a==='light'?a:matchMedia('${DARK}').matches?'dark':'light');if(localStorage.getItem('${LOOK_KEY}')==='ir')d.setAttribute('data-rv-look','ir');if(/Android/i.test(navigator.userAgent))d.setAttribute('data-rv-flat','')}catch(e){}})()`;
