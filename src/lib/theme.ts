/** Light and dark mode, and Veg mode: names shared by the head script, the switches and the server. */
export const THEME_KEY = "checkinn_theme";
export const VEG_COOKIE = "checkinn_veg";
/** The browser bar colour for each theme (the page background). */
export const BAR = { light: "#faf8f3", dark: "#0c1311" };

/**
 * Runs in <head>, before the page paints: puts <html class="dark"> on when this browser chose dark mode, or when it
 * never chose and the phone or computer is set to dark. The admin panel always stays light.
 */
export const themeScript = `(function(){try{var d=document.documentElement,s=localStorage.getItem("${THEME_KEY}");if(location.pathname.indexOf("/admin")===0)return;if(s==="dark"||(s!=="light"&&matchMedia("(prefers-color-scheme: dark)").matches))d.classList.add("dark")}catch(e){}})()`;
