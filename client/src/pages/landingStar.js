// ה-💥 של כותרת דף הבית, חי: בוער מרגע הטעינה, יוצא ללוות את הגלילה (landingMotion.js), ובסוף – בום.
// ציור אחד קטן ב-WebGL שזז עם הדף, ושובל ניצוצות ב-Canvas. דקורציה בלבד: בלי WebGL הדף עובד בדיוק אותו דבר.

const FRAG = `precision highp float;
varying vec2 v; uniform float t, heat, dark;
float h(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float n(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f); return mix(mix(h(i), h(i+vec2(1,0)), f.x), mix(h(i+vec2(0,1)), h(i+vec2(1,1)), f.x), f.y); }
float fbm(vec2 p){ float a = .5, s = 0.; for (int i = 0; i < 4; i++) { s += a*n(p); p = mat2(1.6,1.2,-1.2,1.6)*p; a *= .5; } return s; }
// צורת ה-💥: קוצים באורכים שונים, וכל אחד מתארך ומתקצר לבדו כמו לשון אש. מחזיר את הרדיוס בכיוון a
float spikes(float a, float seed, float live){
  float n0 = 12., u = (a / 6.28318 + .5) * n0, i = floor(u), f = fract(u);
  float c = .5 + (h(vec2(i, seed)) - .5) * .34;                       // הקודקוד לא בדיוק באמצע
  float k = f < c ? f / c : (1. - f) / (1. - c);
  float len = mix(.74, 1., h(vec2(i, seed + 7.))) * (mod(i, 2.) < .5 ? 1. : .8);
  len *= 1. + live * (n(vec2(i * 3.7, t * 2.3 + seed)) - .5) * .55;
  return mix(.40, len, pow(k, 1.25));
}
void main(){
  float a = atan(v.y, v.x), r = length(v), R = .60 * (1. + .035 * sin(t * 2.1));
  float wob = (fbm(v * 5. + vec2(0., -t * .9)) - .47) * .16;           // השוליים רועדים כמו להבה
  float px = .022, q = r / R + wob * smoothstep(.1, .5, r);
  float s1 = spikes(a, 1., 1.), s2 = spikes(a, 1., 1.3) * .74, s3 = spikes(a + .12, 4., 1.5) * .50;
  float outer = smoothstep(px, -px, q - s1), mid = smoothstep(.09, -.07, q - s2), core = smoothstep(.13, -.12, q - s3);
  // החומר: להט שזורם מהמרכז החוצה
  float flow = fbm(vec2(a * 2.6, r * 7. - t * 1.5)), grain = fbm(v * 7. - vec2(t * .25, t * .8));
  vec3 c = mix(vec3(.90, .13, .02), vec3(1., .38, .03), smoothstep(.25, .75, flow + (s1 - q) * .5));
  c = mix(c, mix(vec3(1., .55, .05), vec3(1., .80, .22), smoothstep(.25, .7, grain)), mid);
  c = mix(c, mix(vec3(1., .88, .42), vec3(1., .99, .90), smoothstep(.42, .12, q)), core);
  c = min(vec3(1.), c * (1. + .09 * (1. + sin(t * 5.3)) * core));
  // הילה חמה
  float fade = smoothstep(1., .55, r), e = max(0., q - s1 * .8);
  float ha = clamp((exp(-e * 5.5) * .62 + exp(-r * 3.2) * .35) * mix(.7, 1., heat) * fade, 0., 1.);
  vec3 hc = mix(vec3(1., .34, .03), vec3(1., .66, .18), exp(-e * 7.));
  gl_FragColor = vec4(mix(hc * ha, c, outer), mix(ha * mix(.85, .35, dark), 1., outer));
}`;

function compile(gl) {
  const mk = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); return s; };
  const p = gl.createProgram();
  gl.attachShader(p, mk(gl.VERTEX_SHADER, 'attribute vec2 p; varying vec2 v; void main(){ v = p; gl_Position = vec4(p, 0., 1.); }'));
  gl.attachShader(p, mk(gl.FRAGMENT_SHADER, FRAG));
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) return null;
  gl.useProgram(p);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0); gl.bindAttribLocation(p, 0, 'p'); gl.vertexAttribPointer(gl.getAttribLocation(p, 'p'), 2, gl.FLOAT, false, 0, 0);
  return { t: gl.getUniformLocation(p, 't'), heat: gl.getUniformLocation(p, 'heat'), dark: gl.getUniformLocation(p, 'dark') };
}

// כתם אור רך לניצוצות (מצויר פעם אחת)
function sprite(core, glow) {
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const x = c.getContext('2d'), g = x.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, core); g.addColorStop(0.14, core); g.addColorStop(0.3, glow); g.addColorStop(1, glow.replace(/[\d.]+\)$/, '0)'));
  x.fillStyle = g; x.fillRect(0, 0, 64, 64); return c;
}


export function createStar(root) {
  const el = document.createElement('div'); el.className = 'lm-star'; el.setAttribute('aria-hidden', 'true');
  const orb = document.createElement('canvas'); orb.className = 'lm-orb';
  const dust = document.createElement('canvas'); dust.className = 'lm-dust';
  el.append(dust, orb); root.append(el);
  const gl = orb.getContext('webgl', { alpha: true, premultipliedAlpha: true, antialias: false, powerPreference: 'low-power' });
  const u = gl && compile(gl);
  if (!u) { el.remove(); return null; }
  let BOX = 0;   // גודל הציור של הכוכב (רוחב ה-💥 עצמו – בערך 60% ממנו). הציור בדיוק בגודל המסך, כדי שיהיה חלק
  const x = dust.getContext('2d');
  const S = { hot: sprite('rgba(255,214,120,1)', 'rgba(255,146,30,.6)'), red: sprite('rgba(255,150,40,1)', 'rgba(250,96,10,.5)') };
  let W = 0, H = 0, D = 1, parts = [], flash = null, px = null, py = null, drawn = false, lost = false;
  orb.addEventListener('webglcontextlost', (e) => { e.preventDefault(); lost = true; el.style.display = 'none'; });
  const size = () => {
    const box = window.innerWidth < 700 ? 120 : 190;
    if (box !== BOX) { BOX = box; const res = Math.round(BOX * Math.min(2, window.devicePixelRatio || 1) * 1.1); orb.width = orb.height = res; orb.style.width = orb.style.height = `${BOX}px`; gl.viewport(0, 0, res, res); }
    W = window.innerWidth; H = window.innerHeight; D = Math.min(1.5, window.devicePixelRatio || 1); dust.width = W * D; dust.height = H * D;
  };
  size();
  const add = (p) => { if (parts.length < 260) parts.push(p); };
  return {
    size,
    // x, y – מיקום על המסך; heat 0–1; scale – גודל; show – 0 כשהכוכב כבר התפוצץ; dark – על רקע כהה
    draw(now, dt, s) {
      if (lost) return;
      const moved = px == null ? 0 : Math.hypot(s.x - px, s.y - py), sc = s.scale * s.show;
      if (sc > 0.01) {
        gl.uniform1f(u.t, now / 1000); gl.uniform1f(u.heat, s.heat); gl.uniform1f(u.dark, s.dark);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
        orb.style.transform = `translate3d(${s.x - BOX / 2}px,${s.y - BOX / 2}px,0) scale(${sc})`;
        // שובל לפי המהירות, ועוד ניצוץ בודד מדי פעם גם במנוחה
        const rate = Math.min(5, moved * 0.16) + (Math.random() < dt * 11 ? 1 : 0);
        for (let i = 0; i < rate; i++) {
          const k = Math.random(), r = BOX * 0.12 * sc, a = Math.random() * 6.28;
          add({ x: (px ?? s.x) + (s.x - (px ?? s.x)) * k + Math.cos(a) * r, y: (py ?? s.y) + (s.y - (py ?? s.y)) * k + Math.sin(a) * r,
            vx: (Math.random() - 0.5) * 26, vy: -18 - Math.random() * 46, life: 0, max: 0.5 + Math.random() * 0.8,
            r: (1.3 + Math.random() * 2.6) * (0.6 + sc * 0.6), k: Math.random() < 0.5 ? 'red' : 'hot', g: 0 });
        }
      }
      orb.style.visibility = sc > 0.01 ? 'visible' : 'hidden';
      px = s.x; py = s.y;
      if (!parts.length && !flash) { if (drawn) { x.setTransform(1, 0, 0, 1, 0, 0); x.clearRect(0, 0, dust.width, dust.height); drawn = false; } return; }
      drawn = true; x.setTransform(D, 0, 0, D, 0, 0); x.clearRect(0, 0, W, H);
      const dy = s.scrolled || 0;   // הניצוצות שייכים לדף, לא למסך
      if (flash) {
        flash.t += dt; flash.y -= dy; const p = flash.t / 0.9;
        if (p >= 1) flash = null;
        else {
          const R = (60 + 420 * (1 - (1 - p) ** 3)) * flash.k, g = x.createRadialGradient(flash.x, flash.y, 0, flash.x, flash.y, R), a = (1 - p) ** 2;
          g.addColorStop(0, `rgba(255,250,228,${a})`); g.addColorStop(0.2, `rgba(255,205,96,${a * 0.62})`); g.addColorStop(0.5, `rgba(255,122,20,${a * 0.26})`); g.addColorStop(1, 'rgba(255,90,10,0)');
          x.fillStyle = g; x.fillRect(flash.x - R, flash.y - R, R * 2, R * 2);
        }
      }
      parts = parts.filter((p) => (p.life += dt) < p.max);
      for (const p of parts) {
        const drag = Math.exp(-dt * (p.g ? 2.3 : 1.2)); p.vx *= drag; p.vy = p.vy * drag + p.g * dt; p.x += p.vx * dt; p.y += p.vy * dt - dy;
        const f = 1 - p.life / p.max, sp = Math.hypot(p.vx, p.vy), len = p.g ? Math.min(7, 1 + sp / 95) : 1, w = p.r * 4 * (0.4 + 0.6 * f);
        x.globalAlpha = Math.min(1, f * 1.7);
        if (len > 1.05) { x.save(); x.translate(p.x, p.y); x.rotate(Math.atan2(p.vy, p.vx)); x.drawImage(S[p.k], -w * len / 2, -w / 2, w * len, w); x.restore(); }
        else x.drawImage(S[p.k], p.x - w / 2, p.y - w / 2, w, w);
      }
      x.globalAlpha = 1;
    },
    burst(cx, cy, k = 1) {
      flash = { x: cx, y: cy, t: 0, k };
      for (let i = 0; i < 150 * k; i++) {
        const a = Math.random() * 6.28, v = (140 + 720 * Math.random() ** 1.7) * Math.sqrt(k);
        add({ x: cx, y: cy, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 90, life: 0, max: 0.7 + Math.random() * 1.1, r: 1.6 + Math.random() * 3.4, k: Math.random() < 0.55 ? 'hot' : 'red', g: 420 });
      }
    },
    // הקנה מידה שבו רוחב ה-💥 הוא w פיקסלים
    fit: (w) => w / (BOX * 0.6),
    remove() { el.remove(); gl.getExtension('WEBGL_lose_context')?.loseContext(); },
  };
}
