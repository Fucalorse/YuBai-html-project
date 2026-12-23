const vertexSource = `
attribute vec2 a_position;
varying vec2 v_uv;
void main() {
  v_uv = vec2((a_position.x + 1.0) * 0.5, (1.0 - a_position.y) * 0.5);
  gl_Position = vec4(a_position, 0.0, 1.0);
}
`;

const fragmentSource = `
precision highp float;
varying vec2 v_uv;
uniform sampler2D u_wallpaper;
uniform vec2 u_imageOrigin;
uniform vec2 u_imageSize;
uniform vec2 u_cardOrigin;
uniform vec2 u_cardSize;
uniform vec2 u_logicalSize;
uniform float u_radius;
uniform float u_bevel;
uniform float u_strength;
uniform float u_opacity;
uniform float u_blur;
uniform float u_color;

void main() {
  vec2 local = v_uv * u_logicalSize;
  vec2 p = local - u_logicalSize * 0.5;
  float radius = min(u_radius, min(u_logicalSize.x, u_logicalSize.y) * 0.5);
  vec2 q = abs(p) - (u_logicalSize * 0.5 - vec2(radius));
  vec2 outside = max(q, vec2(0.0));
  float outsideLength = length(outside);
  float distance = outsideLength + min(max(q.x, q.y), 0.0) - radius;
  float coverage = 1.0 - smoothstep(-0.65, 0.65, distance);
  if (coverage <= 0.0) discard;

  // Keep a single sample when the material has no blur.
  float glint = 0.0;
  vec2 displacement = vec2(0.0);
  float depth = max(-distance, 0.0);
  if (depth < u_bevel) {
    vec2 normal = vec2(0.0);
    if (outsideLength > 0.0001) {
      normal = outside / outsideLength * sign(p);
    } else if (q.x > q.y) {
      normal.x = sign(p.x);
    } else {
      normal.y = sign(p.y);
    }
    float edge = 1.0 - smoothstep(0.0, u_bevel, depth);
    float amount = edge * 0.46;
    float light = dot(normal, vec2(-0.55, -0.83));
    glint = pow(abs(light), 5.0) * max(0.0, 1.0 - abs(depth - 2.0) / 2.0);
    displacement = normal * u_strength * amount * (u_cardSize / u_logicalSize);
  }

  vec2 samplePosition = u_cardOrigin + v_uv * u_cardSize + displacement;
  vec2 uv = (samplePosition - u_imageOrigin) / u_imageSize;
  vec3 color = texture2D(u_wallpaper, uv).rgb;
  if (u_blur > 0.0) {
    vec2 stepUV = vec2(u_blur) / u_imageSize * 0.55;
    color = color * 0.2;
    for (int i = 0; i < 8; i++) {
      float angle = float(i) * 2.39996;
      color += 0.1 * texture2D(u_wallpaper, uv + vec2(cos(angle), sin(angle)) * stepUV * sqrt(float(i+1))).rgb;
    }
  }
  color = mix(color, vec3(0.95, 0.99, 1.0), glint * 0.65);
  float luminance = dot(color, vec3(0.2126, 0.7152, 0.0722));
  color = mix(vec3(luminance), color, u_color);
  gl_FragColor = vec4(color, coverage * u_opacity);
}
`;

function compileShader(gl, kind, source) {
  const shader = gl.createShader(kind);
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (gl.getShaderParameter(shader, gl.COMPILE_STATUS)) return shader;
  gl.deleteShader(shader);
  return null;
}

const cardFields = [
  "x", "y", "width", "height", "logicalWidth", "logicalHeight",
  "radius", "bevel", "strength", "opacity", "blur", "color",
];

function sameFrame(previous, scene, cards, width, height) {
  if (!previous || previous.width !== width || previous.height !== height ||
      previous.cards.length !== cards.length) return false;

  const equal = (a, b) => Math.abs(a - b) < 0.01;
  for (const key of ["width", "height", "x", "y", "imageWidth", "imageHeight"]) {
    if (!equal(previous.scene[key], scene[key])) return false;
  }
  for (let i = 0; i < cards.length; i += 1) {
    for (const field of cardFields) {
      if (!equal(previous.cards[i][field], cards[i][field])) return false;
    }
  }
  return true;
}

// Homepage cards share this one GL context and one wallpaper texture.
// The content and glass rims remain ordinary HTML/CSS above the canvas.
export function createGpuGlass(canvas, image, onStatusChange) {
  const gl = canvas.getContext("webgl", {
    alpha: true,
    antialias: false,
    depth: false,
    stencil: false,
    premultipliedAlpha: true,
    preserveDrawingBuffer: false,
    powerPreference: "default",
    failIfMajorPerformanceCaveat: true,
  });
  if (!gl) return null;

  const vertex = compileShader(gl, gl.VERTEX_SHADER, vertexSource);
  const fragment = compileShader(gl, gl.FRAGMENT_SHADER, fragmentSource);
  if (!vertex || !fragment) {
    if (vertex) gl.deleteShader(vertex);
    if (fragment) gl.deleteShader(fragment);
    return null;
  }

  const program = gl.createProgram();
  gl.attachShader(program, vertex);
  gl.attachShader(program, fragment);
  gl.linkProgram(program);
  gl.deleteShader(vertex);
  gl.deleteShader(fragment);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    gl.deleteProgram(program);
    return null;
  }

  gl.useProgram(program);
  const buffer = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
  const position = gl.getAttribLocation(program, "a_position");
  gl.enableVertexAttribArray(position);
  gl.vertexAttribPointer(position, 2, gl.FLOAT, false, 0, 0);

  const uniforms = {};
  for (const name of [
    "u_wallpaper", "u_imageOrigin", "u_imageSize", "u_cardOrigin",
    "u_cardSize", "u_logicalSize", "u_radius", "u_bevel", "u_strength", "u_opacity", "u_blur", "u_color",
  ]) {
    uniforms[name] = gl.getUniformLocation(program, name);
  }

  const texture = gl.createTexture();
  gl.activeTexture(gl.TEXTURE0);
  gl.bindTexture(gl.TEXTURE_2D, texture);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.uniform1i(uniforms.u_wallpaper, 0);
  gl.clearColor(0, 0, 0, 0);
  gl.enable(gl.BLEND);
  gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);

  let ready = false;
  let disposed = false;
  let previousFrame = null;
  let hasDrawn = false;
  let warmed = false;

  async function uploadTexture() {
    if (disposed || !image.naturalWidth) return;
    let bitmap = null;
    try {
      // The original full-resolution PNG stays in the visible wallpaper.
      // One smaller GPU texture is sufficient for the softened optical samples.
      const maxWidth = window.innerWidth < 680 ? 1920 : 2560;
      const textureWidth = Math.min(image.naturalWidth, maxWidth, gl.getParameter(gl.MAX_TEXTURE_SIZE));
      const textureHeight = Math.round(image.naturalHeight * textureWidth / image.naturalWidth);
      if (typeof createImageBitmap === "function") {
        try {
          // Prepare the bounded texture asynchronously so a full-resolution
          // decode/resize does not block the hero's entrance animation.
          bitmap = await createImageBitmap(image, {
            resizeWidth: textureWidth,
            resizeHeight: textureHeight,
            resizeQuality: "high",
            imageOrientation: "none",
          });
        } catch {
          // Older browsers can still prepare the identical texture on a canvas.
        }
      }
      if (disposed || gl.isContextLost()) return;
      gl.bindTexture(gl.TEXTURE_2D, texture);
      if (bitmap) {
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, bitmap);
      } else {
        const samplingCanvas = document.createElement("canvas");
        samplingCanvas.width = textureWidth;
        samplingCanvas.height = textureHeight;
        const context = samplingCanvas.getContext("2d");
        if (!context) return;
        context.imageSmoothingQuality = "high";
        context.drawImage(image, 0, 0, textureWidth, textureHeight);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, samplingCanvas);
        samplingCanvas.width = 1;
        samplingCanvas.height = 1;
      }
      ready = gl.getError() === gl.NO_ERROR;
      onStatusChange();
    } catch {
      ready = false;
      onStatusChange();
    } finally {
      bitmap?.close();
    }
  }

  const onContextLost = (event) => {
    event.preventDefault();
    ready = false;
    onStatusChange();
  };
  canvas.addEventListener("webglcontextlost", onContextLost);

  if (image.complete && image.naturalWidth) uploadTexture();
  else image.addEventListener("load", uploadTexture, { once: true });

  return {
    get ready() {
      return ready;
    },
    render(scene, cards) {
      if (!ready || disposed) return;
      if (!cards.length && !hasDrawn && warmed) return;

      // The CSS rim stays at native resolution; the optical texture is softly
      // sampled, so this cap avoids unnecessarily large framebuffer allocations.
      const pixelBudget = 1_600_000;
      const dpr = Math.min(
        window.devicePixelRatio || 1,
        1,
        Math.sqrt(pixelBudget / Math.max(1, scene.width * scene.height)),
      );
      const canvasWidth = Math.round(scene.width * dpr);
      const canvasHeight = Math.round(scene.height * dpr);
      if (sameFrame(previousFrame, scene, cards, canvasWidth, canvasHeight)) return;
      const viewportChanged = !previousFrame || previousFrame.scene.width !== scene.width ||
        previousFrame.scene.height !== scene.height;
      previousFrame = { scene, cards, width: canvasWidth, height: canvasHeight };

      if (canvas.width !== canvasWidth || canvas.height !== canvasHeight) {
        canvas.width = canvasWidth;
        canvas.height = canvasHeight;
      }
      if (viewportChanged) {
        canvas.style.width = `${scene.width}px`;
        canvas.style.height = `${scene.height}px`;
      }

      gl.disable(gl.SCISSOR_TEST);
      gl.viewport(0, 0, canvasWidth, canvasHeight);
      gl.clear(gl.COLOR_BUFFER_BIT);
      hasDrawn = Boolean(cards.length);

      gl.useProgram(program);
      gl.bindTexture(gl.TEXTURE_2D, texture);
      gl.uniform2f(uniforms.u_imageOrigin, scene.x, scene.y);
      gl.uniform2f(uniforms.u_imageSize, scene.imageWidth, scene.imageHeight);

      if (!warmed) {
        // Initialize the framebuffer and GPU shader while the hero is visible,
        // before the first article card enters the viewport.
        gl.viewport(0, 0, 128, 80);
        gl.uniform2f(uniforms.u_cardOrigin, 0, 0);
        gl.uniform2f(uniforms.u_cardSize, 128, 80);
        gl.uniform2f(uniforms.u_logicalSize, 128, 80);
        gl.uniform1f(uniforms.u_radius, 24);
        gl.uniform1f(uniforms.u_bevel, 16);
        gl.uniform1f(uniforms.u_strength, 32);
        gl.uniform1f(uniforms.u_opacity, 0);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
        warmed = true;
      }

      for (const card of cards) {
        gl.viewport(
          Math.round(card.x * dpr),
          Math.round(canvasHeight - (card.y + card.height) * dpr),
          Math.max(1, Math.round(card.width * dpr)),
          Math.max(1, Math.round(card.height * dpr)),
        );
        gl.uniform2f(uniforms.u_cardOrigin, card.x, card.y);
        gl.uniform2f(uniforms.u_cardSize, card.width, card.height);
        gl.uniform2f(uniforms.u_logicalSize, card.logicalWidth, card.logicalHeight);
        gl.uniform1f(uniforms.u_radius, card.radius);
        gl.uniform1f(uniforms.u_bevel, card.bevel);
        gl.uniform1f(uniforms.u_strength, card.strength);
        gl.uniform1f(uniforms.u_opacity, card.opacity);
        gl.uniform1f(uniforms.u_blur, card.blur);
        gl.uniform1f(uniforms.u_color, card.color / 100);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      }
    },
    dispose() {
      disposed = true;
      ready = false;
      image.removeEventListener("load", uploadTexture);
      canvas.removeEventListener("webglcontextlost", onContextLost);
      gl.deleteTexture(texture);
      gl.deleteBuffer(buffer);
      gl.deleteProgram(program);
    },
  };
}
