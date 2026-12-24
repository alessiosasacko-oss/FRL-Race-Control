// Loads the 3D earth (globe.gl) once, only when the intro is shown.

const GLOBE_SCRIPT = "https://unpkg.com/globe.gl@2.46.2/dist/globe.gl.min.js";

type Controls = { autoRotate: boolean; autoRotateSpeed: number; enableZoom: boolean; enableRotate: boolean; enablePan: boolean };
/** The part of the globe.gl API used here (chainable setters). */
export type GlobeInstance = {
  [method: string]: (...args: never[]) => GlobeInstance;
} & {
  controls(): Controls;
  pointOfView(view: { lat: number; lng: number; altitude: number }, ms?: number): GlobeInstance;
  _destructor?: () => void;
};
type GlobeFactory = () => (element: HTMLElement) => GlobeInstance;

let globeLibrary: Promise<GlobeFactory> | null = null;
export function loadGlobe(): Promise<GlobeFactory> {
  const existing = (window as unknown as { Globe?: GlobeFactory }).Globe;
  if (existing) return Promise.resolve(existing);
  globeLibrary ??= new Promise<GlobeFactory>((resolve, reject) => {
    const script = document.createElement("script");
    script.src = GLOBE_SCRIPT;
    script.async = true;
    script.crossOrigin = "anonymous";
    script.onload = () => {
      const library = (window as unknown as { Globe?: GlobeFactory }).Globe;
      if (library) resolve(library);
      else reject(new Error("GLOBE_MISSING"));
    };
    script.onerror = () => {
      globeLibrary = null;
      reject(new Error("GLOBE_LOAD_FAILED"));
    };
    document.head.appendChild(script);
  });
  return globeLibrary;
}
