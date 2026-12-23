import { useLayoutEffect, useId, useRef } from "react";
import { registerGlassSurface, requestSceneFrame } from "../glassScene";
import { useLook, material } from "../settings";

const lensCache = new Map();

function smoothstep(edge0, edge1, value) {
  const t = Math.min(1, Math.max(0, (value - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

// Generate a rounded-rectangle lens: the red and green channels encode
// the horizontal and vertical displacement along the glass bevel.
function createLensMap(width, height, cornerRadius, bevelWidth) {
  // A small size bucket avoids generating nearly identical maps during resize.
  width = Math.max(8, Math.round(width / 4) * 4);
  height = Math.max(8, Math.round(height / 4) * 4);
  const radius = Math.min(cornerRadius, width / 2, height / 2);
  const key = [width, height, radius, bevelWidth].join(":");
  if (lensCache.has(key)) return lensCache.get(key);

  const resolution = Math.min(1, 280 / Math.max(width, height));
  const mapWidth = Math.max(20, Math.ceil(width * resolution));
  const mapHeight = Math.max(20, Math.ceil(height * resolution));
  const canvas = document.createElement("canvas");
  canvas.width = mapWidth;
  canvas.height = mapHeight;

  const context = canvas.getContext("2d");
  if (!context) return "";

  const data = context.createImageData(mapWidth, mapHeight);
  const halfWidth = width / 2;
  const halfHeight = height / 2;

  for (let y = 0; y < mapHeight; y += 1) {
    for (let x = 0; x < mapWidth; x += 1) {
      const px = ((x + 0.5) / mapWidth) * width - halfWidth;
      const py = ((y + 0.5) / mapHeight) * height - halfHeight;
      const qx = Math.abs(px) - (halfWidth - radius);
      const qy = Math.abs(py) - (halfHeight - radius);
      const outsideX = Math.max(qx, 0);
      const outsideY = Math.max(qy, 0);
      const outsideLength = Math.hypot(outsideX, outsideY);
      const distance = outsideLength + Math.min(Math.max(qx, qy), 0) - radius;
      const depth = Math.max(-distance, 0);

      let normalX = 0;
      let normalY = 0;
      if (outsideLength > 0) {
        normalX = (outsideX / outsideLength) * Math.sign(px);
        normalY = (outsideY / outsideLength) * Math.sign(py);
      } else if (qx > qy) {
        normalX = Math.sign(px);
      } else {
        normalY = Math.sign(py);
      }

      const edge = 1 - smoothstep(0, bevelWidth, depth);
      const innerBend = Math.sin(Math.PI * Math.min(depth / bevelWidth, 1));
      const strength = Math.min(0.48, edge * 0.43 + innerBend * 0.07);
      const index = (y * mapWidth + x) * 4;

      data.data[index] = Math.round(128 + normalX * strength * 255);
      data.data[index + 1] = Math.round(128 + normalY * strength * 255);
      data.data[index + 2] = 128;
      data.data[index + 3] = 255;
    }
  }

  context.putImageData(data, 0, 0);
  const url = canvas.toDataURL("image/png");
  if (lensCache.size >= 24) lensCache.delete(lensCache.keys().next().value);
  lensCache.set(key, url);
  return url;
}

function setRectangle(element, x, y, width, height) {
  element.setAttribute("x", x);
  element.setAttribute("y", y);
  element.setAttribute("width", width);
  element.setAttribute("height", height);
}

export default function GlassLayer({
  kind,
  trackPointer = true,
  useGpu = false,
  plane = "home",
}) {
  const look = useLook();
  const {wallpaper, reduced} = look;
  const {radius, bend, bevel, blur, color, texture, follow, lightX, lightY} = material(look, kind);
  const strength = bevel ? bend : 0;
  const id = useId().replace(/[^a-zA-Z0-9]/g, "");
  const filterId = `lens-${id}`;
  const layerRef = useRef(null);
  const svgRef = useRef(null);
  const filterRef = useRef(null);
  const mapRef = useRef(null);
  const displacementRef = useRef(null);
  const imageRef = useRef(null);

  useLayoutEffect(() => {
    const layer = layerRef.current;
    const host = layer.parentElement;
    const isDialog = host instanceof HTMLDialogElement;
    let lastWidth = 0;
    let lastHeight = 0;
    let logicalWidth = 0;
    let logicalHeight = 0;
    let lastImageGeometry = "";
    let lastPointerPosition = "";
    let lastDisplacement = strength;
    let pointerFrame = 0;
    let nextPointer = null;
    let usingGpu = false;
    let visible = true;


    const read = (scene, gpuReady) => {
      if (!visible || (isDialog && !host.open)) return;
      const rect = layer.getBoundingClientRect();
      // Allow ResizeObserver to supply dimensions; if a surface has just
      // mounted, read them here together with the other frame geometry.
      const width = logicalWidth || layer.clientWidth;
      const height = logicalHeight || layer.clientHeight;
      logicalWidth = width;
      logicalHeight = height;

      if (
        !width || !height || !rect.width || !rect.height ||
        rect.bottom < -50 || rect.top > scene.height + 50 ||
        rect.right < -50 || rect.left > scene.width + 50
      ) return;

      if (useGpu && gpuReady) {
        const motionOpacity = Number.parseFloat(host.style.opacity);
        const opacity = texture / 100 * (Number.isFinite(motionOpacity) ? motionOpacity : 1);
        const card = {
          x: rect.left,
          y: rect.top,
          width: rect.width,
          height: rect.height,
          logicalWidth: width,
          logicalHeight: height,
          radius,
          bevel: Math.min(bevel, width / 2, height / 2), blur, color,
          strength: lastDisplacement,
          opacity,
        };
        const write = usingGpu ? null : () => {
          host.dataset.glassGpu = "true";
          usingGpu = true;
        };
        return { card: opacity > 0.015 ? card : null, write };
      }

      if (useGpu) {
        if (!usingGpu) return;
        return { write: () => {
          delete host.dataset.glassGpu;
          usingGpu = false;
        } };
      }

      const sizeChanged = width !== lastWidth || height !== lastHeight;

      // Sampling the same fixed wallpaper coordinates preserves the illusion
      // even when Motion scales and translates the surrounding card.
      // Sample a fixed dialog at its resting size, even during its opening spring.
      const scaleX = isDialog ? 1 : width / rect.width;
      const scaleY = isDialog ? 1 : height / rect.height;
      const imageX = isDialog ? scene.x - host.offsetLeft - host.clientLeft : (scene.x - rect.left) * scaleX;
      const imageY = isDialog ? scene.y - host.offsetTop - host.clientTop : (scene.y - rect.top) * scaleY;
      const imageWidth = scene.imageWidth * scaleX;
      const imageHeight = scene.imageHeight * scaleY;
      const geometry = [imageX, imageY, imageWidth, imageHeight]
        .map((value) => value.toFixed(2)).join(":");

      if (!sizeChanged && geometry === lastImageGeometry) return;

      return { write: () => {
        if (sizeChanged) {
          svgRef.current.setAttribute("viewBox", `0 0 ${width} ${height}`);
          // Refraction samples beyond the visible bevel. Give the optical
          // input room so the rounded glass does not expose clipped pixels.
          const padding = Math.ceil((strength + 5) * 0.5 + 3);
          setRectangle(filterRef.current, -padding, -padding, width + padding * 2, height + padding * 2);
          setRectangle(mapRef.current, 0, 0, width, height);
          const map = createLensMap(width, height, radius, Math.max(1, Math.min(bevel, width / 2, height / 2)));
          if (map) mapRef.current.setAttribute("href", map);
          lastWidth = width;
          lastHeight = height;
        }

        if (geometry !== lastImageGeometry) {
          setRectangle(imageRef.current, imageX, imageY, imageWidth, imageHeight);
          lastImageGeometry = geometry;
        }
      } };
    };

    const renderPointer = () => {
      pointerFrame = 0;
      if (!nextPointer) return;
      const bounds = host.getBoundingClientRect();
      if (!bounds.width || !bounds.height) return;
      const x = Math.max(0, Math.min(1, (nextPointer.x - bounds.left) / bounds.width));
      const y = Math.max(0, Math.min(1, (nextPointer.y - bounds.top) / bounds.height));
      const pointX = `${(lightX + (x - lightX / 100) * follow).toFixed(1)}%`;
      const pointY = `${(lightY + (y - lightY / 100) * follow).toFixed(1)}%`;
      const position = `${pointX}:${pointY}`;
      if (position !== lastPointerPosition) {
        host.style.setProperty("--light-x", pointX);
        host.style.setProperty("--light-y", pointY);
        lastPointerPosition = position;
      }
      // A large, stationary lens only needs the moving highlight.
      if (trackPointer === "light" || !strength) return;
      const extra = Math.min(5, Math.abs(x - 0.5) * 5 + Math.abs(y - 0.5) * 5);
      const displacement = Math.round((strength + extra) * 4) / 4;
      if (displacement !== lastDisplacement) {
        if (usingGpu) requestSceneFrame();
        else if (!useGpu) displacementRef.current.setAttribute("scale", displacement);
        lastDisplacement = displacement;
      }
    };

    const movePointer = (event) => {
      if (event.pointerType === "touch") return;
      nextPointer = { x: event.clientX, y: event.clientY };
      if (!pointerFrame) pointerFrame = requestAnimationFrame(renderPointer);
    };

    const leavePointer = () => {
      nextPointer = null;
      if (lastDisplacement !== strength) {
        if (usingGpu) requestSceneFrame();
        else if (!useGpu) displacementRef.current.setAttribute("scale", strength);
        lastDisplacement = strength;
      }
      lastPointerPosition = "";
      host.style.removeProperty("--light-x");
      host.style.removeProperty("--light-y");
    };

    const unregister = registerGlassSurface(read, plane);
    const observer = new ResizeObserver(([entry]) => {
      logicalWidth = Math.round(entry.contentRect.width);
      logicalHeight = Math.round(entry.contentRect.height);
      requestSceneFrame();
    });
    observer.observe(layer);
    const visibility = useGpu && plane === "home" ? new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      requestSceneFrame();
    }, { rootMargin: "120px" }) : null;
    visibility?.observe(layer);

    if (trackPointer && !reduced && follow) {
      host.addEventListener("pointermove", movePointer, { passive: true });
      host.addEventListener("pointerleave", leavePointer);
    }

    return () => {
      observer.disconnect();
      visibility?.disconnect();
      unregister();
      if (pointerFrame) cancelAnimationFrame(pointerFrame);
      delete host.dataset.glassGpu;
      host.style.removeProperty("--light-x");
      host.style.removeProperty("--light-y");
      host.removeEventListener("pointermove", movePointer);
      host.removeEventListener("pointerleave", leavePointer);
    };
  }, [radius, strength, bevel, trackPointer, useGpu, plane, reduced, follow, lightX, lightY, texture, blur, color, wallpaper]);

  return (
    <span className="glass-optics" data-gpu-capable={useGpu ? "true" : undefined} ref={layerRef} aria-hidden="true">
      {!useGpu && <svg
        className="glass-refraction"
        ref={svgRef}
        preserveAspectRatio="none"
        focusable="false"
      >
        <defs>
          <filter
            ref={filterRef}
            id={filterId}
            x="0"
            y="0"
            width="1"
            height="1"
            filterUnits="userSpaceOnUse"
            primitiveUnits="userSpaceOnUse"
            colorInterpolationFilters="sRGB"
          >
            <feGaussianBlur in="SourceGraphic" stdDeviation={blur} result="softened" />
            <feImage ref={mapRef} width="1" height="1" preserveAspectRatio="none" result="lens" />
            <feDisplacementMap
              ref={displacementRef}
              in="softened"
              in2="lens"
              scale={strength}
              xChannelSelector="R"
              yChannelSelector="G"
              result="refracted"
            />
            <feColorMatrix in="refracted" type="saturate" values={color / 100} />
          </filter>
        </defs>
        <g filter={`url(#${filterId})`}>
          <image ref={imageRef} href={wallpaper} preserveAspectRatio="none" />
        </g>
      </svg>}
      <span className="glass-tint" />
      <span className="glass-light" />
      <span className="glass-rim" />
    </span>
  );
}
