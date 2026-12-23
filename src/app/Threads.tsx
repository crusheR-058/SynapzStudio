import { useEffect, useRef } from 'react'

// The light on the landing page: a picture's own pixels, drawn out from its edges
// into threads that run across the page. It looks for the [data-film] boxes in the
// element around it. One box throws light to both sides; between two, the threads
// draw together and cross the gap. On a narrow screen everything runs downwards.

export interface Film {
  url: string
  /** How the picture sits in its box: the styles that .still img takes. */
  crop: Record<string, number>
}

const VERT = `attribute vec2 aPos; void main(){ gl_Position = vec4(aPos, 0.0, 1.0); }`

const FRAG = `
precision highp float;
uniform vec2 uRes;
uniform vec4 uA, uB; // left, top, right, bottom of the boxes, y down
uniform float uPair, uTurn, uTime, uMix, uReach;
uniform vec4 uCrop0, uCrop1; // the part of each picture that shows
uniform sampler2D uFrom, uTo;

float hash(float n) { return fract(sin(n * 91.345) * 47453.5453); }
float noise(float x) {
  float i = floor(x), f = fract(x);
  return mix(hash(i), hash(i + 1.0), f * f * (3.0 - 2.0 * f));
}

// at.x runs along the threads, at.y across them.
vec3 picture(vec2 at) {
  vec2 p = uTurn > 0.5 ? at.yx : at;
  return mix(
    texture2D(uFrom, mix(uCrop0.xy, uCrop0.zw, p)).rgb,
    texture2D(uTo, mix(uCrop1.xy, uCrop1.zw, p)).rgb,
    uMix);
}

// loose is 0 at the picture, where a sheet has to match its edge, and 1 away from it.
vec3 sheet(float into, float v, float k, float loose, float px, float run, float cells) {
  float a = abs(v);
  if (a >= 1.0) return vec3(0.0);
  vec3 c = picture(vec2(into, v * 0.5 + 0.5));
  float grey = dot(c, vec3(0.3, 0.6, 0.1));
  c = mix(c, max(mix(vec3(grey), c, 1.35), 0.0) * 1.3 + 0.012, loose);
  float broad = noise(v * 8.0 + k * 17.0 + uTime * 0.06);
  float fine = noise(v * min(90.0, px * 0.3) + k * 31.0);
  c *= mix(1.0, 0.1 + 1.5 * broad * broad + 1.7 * fine * fine * broad, loose);
  c *= smoothstep(1.0, 0.99 - 0.55 * min(1.0, loose * 1.5), a); // the rim softens on the way
  // Signals: now and then one thread carries a bright pulse away from the picture.
  float cell = v * cells + k * 40.0;
  float id = floor(cell);
  float at = fract(run * 0.15 - uTime * (0.04 + 0.05 * hash(id)) + hash(id + 3.0));
  float pulse = smoothstep(0.045, 0.0, abs(at - 0.5)) * step(0.55, hash(id + 7.0));
  c += (c * 2.5 + 0.05) * pulse * loose * smoothstep(0.55, 1.0, 1.0 - abs(fract(cell) - 0.5) * 2.0);
  return c;
}

// Bright light keeps its colour instead of burning out to yellow or white.
vec3 glow(vec3 c, float loose) {
  float top = max(c.r, max(c.g, c.b)) + 0.001;
  return c * mix(1.0, 0.85 * (1.0 - exp(-top * 1.5)) / top, loose);
}

void main() {
  vec2 p = vec2(gl_FragCoord.x, uRes.y - gl_FragCoord.y);
  vec4 A = uA, B = uB;
  if (uTurn > 0.5) { p = p.yx; A = A.yxwz; B = B.yxwz; }
  float h = A.w - A.y;
  float y = (p.y - (A.y + A.w) * 0.5) / (h * 0.5);
  float right = uPair > 0.5 ? B.z : A.z;
  vec3 sum = vec3(0.0);

  if (p.x <= A.x || p.x >= right) {
    bool before = p.x <= A.x;
    float d = (before ? A.x - p.x : p.x - right) / h;
    float loose = 1.0 - exp(-d * 1.7);
    for (int i = 0; i < 3; i++) {
      float k = float(i);
      float ph = k * 2.4 + (before ? 0.0 : 1.7);
      float mid = loose * ((0.25 + 0.2 * k) * sin(d * (0.8 + 0.2 * k) + ph - uTime * 0.11) - 0.12 * d);
      float wide = 1.0 + loose * d * (0.3 + 0.32 * k);
      float turn = cos(d * 0.8 + ph * 0.6 + uTime * 0.07);
      wide *= mix(1.0, 0.35 + 0.65 * turn * turn, loose);
      float into = loose * (0.05 + 0.1 * k + 0.04 * sin(d * 1.3 + ph));
      sum += sheet(before ? into : 1.0 - into, (y - mid) / wide, k, loose, h * 0.5 * wide, d, 24.0);
    }
    sum = glow(sum * mix(0.333, 0.85, loose), loose) * exp(-d * (uPair > 0.5 ? 1.1 + 1.4 * uTurn : 0.2 + 0.6 * uTurn)); // text lies on it when it runs down
    sum *= smoothstep(uReach, uReach - 1.5, d);
  } else if (uPair > 0.5 && p.x > A.z && p.x < B.x) {
    float gap = B.x - A.z;
    float t = (p.x - A.z) / gap;
    float pinch = 4.0 * t * (1.0 - t);
    float loose = smoothstep(0.0, 0.6, pinch);
    for (int i = 0; i < 3; i++) {
      float k = float(i);
      float mid = pinch * 0.2 * sin(t * 6.283 + k * 2.1 - uTime * 0.3);
      float wide = mix(1.0, 0.14 + 0.16 * k, smoothstep(0.0, 1.0, pinch));
      sum += sheet(1.0 - t, (y - mid) / wide, k, loose, h * 0.5 * wide, t * gap / h * 1.6, 7.0);
    }
    sum = glow(sum * mix(0.333, 0.95, loose), loose);
  }

  float grain = (hash(dot(gl_FragCoord.xy, vec2(0.129898, 0.78233))) - 0.5) / 128.0;
  sum = clamp(sum + grain * step(0.002, dot(sum, vec3(1.0))), 0.0, 1.0);
  gl_FragColor = vec4(sum, max(sum.r, max(sum.g, sum.b)));
}`

const UNIFORMS = ['uRes', 'uA', 'uB', 'uPair', 'uTurn', 'uTime', 'uMix', 'uReach', 'uCrop0', 'uCrop1', 'uFrom', 'uTo']

/** The part of a 16:9 picture that shows in the box. The same sums as .still img. */
function shownPart(box: DOMRect, crop: Film['crop']): [number, number, number, number] {
  const w = Math.max(box.width * crop['--zx'], (box.height * crop['--zy'] * 16) / 9)
  const x = (1 - box.width / w) / 2
  const height = box.height / ((w * 9) / 16)
  const y = (1 - height) * crop['--fy']
  return [x, y, 1 - x, y + height]
}

function start(canvas: HTMLCanvasElement) {
  const gl = canvas.getContext('webgl', { antialias: false, premultipliedAlpha: true })
  if (!gl) return null
  const prog = gl.createProgram()!
  for (const [type, src] of [[gl.VERTEX_SHADER, VERT], [gl.FRAGMENT_SHADER, FRAG]] as const) {
    const s = gl.createShader(type)!
    gl.shaderSource(s, src)
    gl.compileShader(s)
    gl.attachShader(prog, s)
  }
  gl.linkProgram(prog)
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return null // the page works without the light
  gl.useProgram(prog)
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer())
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW)
  const aPos = gl.getAttribLocation(prog, 'aPos')
  gl.enableVertexAttribArray(aPos)
  gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, 0, 0)
  const u = Object.fromEntries(UNIFORMS.map((n) => [n, gl.getUniformLocation(prog, n)]))
  gl.uniform1i(u.uFrom, 0)
  gl.uniform1i(u.uTo, 1)

  const narrow = matchMedia('(max-width: 760px), (max-aspect-ratio: 1)') // as in landing.css
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches
  const textures = new Map<string, WebGLTexture>()
  let [from, to]: (Film | null)[] = [null, null]
  let [changedAt, startedAt, raf] = [0, 0, 0]

  const draw = (now: number) => {
    const boxes = canvas.parentElement!.querySelectorAll('[data-film]')
    if (!from || !to || !boxes.length) return
    const page = canvas.getBoundingClientRect()
    if (!page.width) return
    // Two million points is plenty for something this soft.
    const scale = Math.min(devicePixelRatio || 1, 1.5, Math.sqrt(2e6 / (page.width * page.height)))
    const [w, h] = [Math.round(page.width * scale), Math.round(page.height * scale)]
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w
      canvas.height = h
      gl.viewport(0, 0, w, h)
    }
    const rects = [boxes[0], boxes[1] ?? boxes[0]].map((b) => b.getBoundingClientRect())
    for (const [name, r] of [['uA', rects[0]], ['uB', rects[1]]] as const)
      gl.uniform4f(
        u[name],
        // A pixel in, under the picture, or a line would show between the two.
        (r.left - page.left) * scale + 1,
        (r.top - page.top) * scale + 1,
        (r.right - page.left) * scale - 1,
        (r.bottom - page.top) * scale - 1,
      )
    gl.uniform2f(u.uRes, w, h)
    gl.uniform1f(u.uPair, +(boxes.length > 1))
    gl.uniform1f(u.uTurn, +narrow.matches)
    gl.uniform1f(u.uTime, still ? 20 : now / 1000)
    gl.uniform1f(u.uMix, still ? 1 : Math.min(1, (now - changedAt) / 900))
    gl.uniform1f(u.uReach, still ? 99 : ((now - startedAt) / 1000) * 4)
    gl.uniform4fv(u.uCrop0, shownPart(rects[0], from.crop))
    gl.uniform4fv(u.uCrop1, shownPart(rects[0], to.crop))
    gl.activeTexture(gl.TEXTURE0)
    gl.bindTexture(gl.TEXTURE_2D, textures.get(from.url)!)
    gl.activeTexture(gl.TEXTURE1)
    gl.bindTexture(gl.TEXTURE_2D, textures.get(to.url)!)
    gl.drawArrays(gl.TRIANGLES, 0, 3)
  }
  const loop = (now: number) => {
    raf = requestAnimationFrame(loop)
    draw(now)
  }

  const inView = new IntersectionObserver(([e]) => {
    cancelAnimationFrame(raf)
    if (!e.isIntersecting) return
    if (still) draw(0)
    else raf = requestAnimationFrame(loop)
  })
  inView.observe(canvas)
  const resized = new ResizeObserver(() => still && draw(0))
  resized.observe(canvas)

  let wanted = ''
  const show = (film: Film) => {
    wanted = film.url
    const ready = () => {
      if (wanted !== film.url) return // another song was picked while this one loaded
      const now = performance.now()
      if (!to) startedAt = now
      from = to ?? film
      to = film
      changedAt = now
      if (still) draw(0)
    }
    if (textures.has(film.url)) return ready()
    const img = new Image()
    img.crossOrigin = 'anonymous'
    img.onload = () => {
      const tex = gl.createTexture()!
      gl.activeTexture(gl.TEXTURE0)
      gl.bindTexture(gl.TEXTURE_2D, tex)
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, img)
      for (const wrap of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T])
        gl.texParameteri(gl.TEXTURE_2D, wrap, gl.CLAMP_TO_EDGE)
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR)
      textures.set(film.url, tex)
      ready()
    }
    img.src = film.url
  }

  return {
    show,
    stop() {
      cancelAnimationFrame(raf)
      inView.disconnect()
      resized.disconnect()
      gl.getExtension('WEBGL_lose_context')?.loseContext()
    },
  }
}

export function Threads({ film }: { film: Film }) {
  const ref = useRef<HTMLCanvasElement>(null)
  const light = useRef<ReturnType<typeof start>>(null)
  useEffect(() => {
    light.current = start(ref.current!)
    return () => light.current?.stop()
  }, [])
  useEffect(() => light.current?.show(film), [film])
  return <canvas ref={ref} className="lp-threads" aria-hidden="true" />
}
