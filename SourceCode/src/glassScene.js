import { createGpuGlass } from "./gpuGlass";

function wallpaperUrl() {
  const data = document.getElementById("wallpaper")?.textContent;
  if (!data) return `${import.meta.env.BASE_URL}wallpaper.png`;
  if (!Uint8Array.fromBase64) return `data:image/png;base64,${data}`;
  const png = new Blob([Uint8Array.fromBase64(data)], { type: "image/png" });
  return URL.createObjectURL(png);
}

export const WALLPAPER_URL = wallpaperUrl();

let preferences = {};
export function configureScene(settings) {
  preferences = settings;
  requestSceneFrame();
}
const surfaces = new Map();
let pendingFrame = 0;
let activeUntil = 0;
let previousScene = "";
let previousDimensions = "";
let reducedMotion = false;
let gpuRenderer = null;
let wallpaperScene = null;

function getSceneGeometry() {
  const width = window.innerWidth;
  const height = window.innerHeight;
  const image = wallpaperScene?.querySelector("img");
  const wallpaperWidth = image?.naturalWidth || 3840;
  const wallpaperHeight = image?.naturalHeight || 2160;
  const { x = 50, y = 50, zoom: scale = 100, calm } = preferences;
  const progress = Math.min(window.scrollY / Math.max(height, 1), 1);
  const parallax = reducedMotion || calm ? 0 : progress;
  const coverScale = Math.max(width / wallpaperWidth, height / wallpaperHeight);
  const zoom = scale / 100 + parallax * 0.055;
  const baseWidth = wallpaperWidth * coverScale;
  const baseHeight = wallpaperHeight * coverScale;
  const imageWidth = baseWidth * zoom;
  const imageHeight = baseHeight * zoom;
  const horizontalAnchor = Math.max(0, x / 100 - (width < 680 ? 0.12 : 0));

  return {
    width,
    height,
    baseWidth,
    baseHeight,
    zoom,
    imageWidth,
    imageHeight,
    x: (width - imageWidth) * horizontalAnchor,
    y: (height - imageHeight) * Math.min(1, y / 100 + 0.13 * parallax),
    progress,
  };
}

function paintScene(time) {
  pendingFrame = 0;
  if (document.hidden) return;
  const scene = getSceneGeometry();
  const signature = [
    scene.x,
    scene.y,
    scene.imageWidth,
    scene.imageHeight,
    scene.progress,
  ].join(":");

  // Read all layout rectangles before changing any SVG attributes. This keeps
  // the browser from repeatedly recalculating layout within a single frame.
  const writes = [];
  const gpuCards = [];
  const reading = document.documentElement.classList.contains("reading");
  const visiblePlane = reading ? "detail" : "home";
  for (const [read, plane] of surfaces) {
    if (plane !== "always" && plane !== visiblePlane) continue;
    const result = read(scene, preferences.gpu && gpuRenderer?.ready === true);
    if (!result) continue;
    if (result.write) writes.push(result.write);
    if (result.card) gpuCards.push(result.card);
  }

  if (signature !== previousScene) {
    const root = wallpaperScene?.style;
    if (!root) return;
    root.setProperty("--wallpaper-x", `${scene.x}px`);
    root.setProperty("--wallpaper-y", `${scene.y}px`);
    root.setProperty("--wallpaper-scale", scene.zoom.toFixed(5));
    const dimensions = `${scene.baseWidth}:${scene.baseHeight}`;
    if (dimensions !== previousDimensions) {
      root.setProperty("--wallpaper-width", `${scene.baseWidth}px`);
      root.setProperty("--wallpaper-height", `${scene.baseHeight}px`);
      previousDimensions = dimensions;
    }
    root.setProperty("--scroll-progress", scene.progress.toFixed(3));
    previousScene = signature;
  }
  for (const write of writes) write();
  gpuRenderer?.render(scene, gpuCards);

  if (time < activeUntil) requestSceneFrame();
}

export function requestSceneFrame(duration = 0) {
  if (document.hidden) return;
  if (duration > 0 && !reducedMotion) activeUntil = Math.max(activeUntil, performance.now() + duration);
  if (!pendingFrame) pendingFrame = requestAnimationFrame(paintScene);
}

export function registerGlassSurface(update, plane) {
  surfaces.set(update, plane);
  requestSceneFrame();
  return () => {
    surfaces.delete(update);
    requestSceneFrame();
  };
}

export function startGlassScene(gpu, status) {
  const scroll = () => requestSceneFrame();
  const resize = () => requestSceneFrame(220);
  const media = window.matchMedia("(prefers-reduced-motion: reduce)");
  const changeMotionPreference = () => {
    reducedMotion = media.matches;
    requestSceneFrame();
  };
  const visibilityChanged = () => {
    if (document.hidden) {
      if (pendingFrame) cancelAnimationFrame(pendingFrame);
      pendingFrame = 0;
      activeUntil = 0;
    } else {
      requestSceneFrame(250);
    }
  };
  reducedMotion = media.matches;
  wallpaperScene = document.querySelector(".wallpaper-scene");
  previousScene = "";
  previousDimensions = "";
  const canvas = document.querySelector(".wallpaper-glass-canvas");
  const image = document.querySelector(".wallpaper-image");
  image.addEventListener("load", resize);
  const updateGpuStatus = () => {
    status(Boolean(gpuRenderer?.ready));
    requestSceneFrame(120);
  };
  const initializeGpu = () => {
    if (!gpu || !canvas || !image) { status(false); return; }
    gpuRenderer?.dispose();
    gpuRenderer = createGpuGlass(canvas, image, updateGpuStatus);
    updateGpuStatus();
  };
  initializeGpu();
  canvas?.addEventListener("webglcontextrestored", initializeGpu);

  window.addEventListener("scroll", scroll, { passive: true });
  window.addEventListener("resize", resize, { passive: true });
  media.addEventListener("change", changeMotionPreference);
  document.addEventListener("visibilitychange", visibilityChanged);
  requestSceneFrame();

  return () => {
    image.removeEventListener("load", resize);
    window.removeEventListener("scroll", scroll);
    window.removeEventListener("resize", resize);
    media.removeEventListener("change", changeMotionPreference);
    document.removeEventListener("visibilitychange", visibilityChanged);
    canvas?.removeEventListener("webglcontextrestored", initializeGpu);
    if (pendingFrame) cancelAnimationFrame(pendingFrame);
    gpuRenderer?.dispose();
    gpuRenderer = null;
    wallpaperScene = null;
    pendingFrame = 0;
    activeUntil = 0;
  };
}
