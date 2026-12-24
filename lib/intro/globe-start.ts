/** Cookie that switches the globe start (loading globe + intro) off on this device. */
export const GLOBE_START_COOKIE = "frl-globe-start";
export const GLOBE_START_OFF = "off";
export const EARTH_TEXTURE = "https://unpkg.com/three-globe@2.41.12/example/img/earth-blue-marble.jpg";
export const NIGHT_SKY = "https://unpkg.com/three-globe@2.41.12/example/img/night-sky.png";

/** Inline check (runs before the first paint): is the globe start switched off? */
export const globeStartOffScript = (attributeTarget: string) =>
  `try{if(document.cookie.split("; ").indexOf("${GLOBE_START_COOKIE}=${GLOBE_START_OFF}")>-1){var t=document.getElementById("${attributeTarget}");if(t)t.setAttribute("data-globe","off")}}catch(_){}`;
