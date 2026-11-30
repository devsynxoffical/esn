export const THEME_KEY = "esn-theme";

/** Runs before the page paints so the saved theme shows without a flash. */
export const THEME_SCRIPT = `try{var t=localStorage.getItem("${THEME_KEY}");if(t==="light"||t==="dark")document.documentElement.setAttribute("data-theme",t)}catch(e){}`;
