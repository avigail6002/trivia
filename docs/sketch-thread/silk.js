// חוטי משי: N חוטים, M נקודות בכל אחד. המיקום מחושב ב-story.js, וכאן רק הציור: גליל דק עם ברק משי שנע לפי הכיוון של החוט,
// עומק אמיתי (חוט עובר מעל חוט) וצל רך על הדף.
const Silk = ((N, M) => {
  const cv = document.getElementById('gl');
  const gl = cv.getContext('webgl2', { alpha: true, premultipliedAlpha: true, antialias: true, depth: true, powerPreference: 'high-performance' });
  // לכל נקודה: x y z רוחב חום. לכל חוט: רדיוס הראש
  const P = new Float32Array(N * M * 5), heads = new Float32Array(N);
  const F = 10, V = new Float32Array(N * M * 2 * F), HV = new Float32Array(N * 4 * 6), idx = new Uint16Array(N * (M - 1) * 6);
  for (let j = 0, k = 0; j < N; j++) for (let i = 0; i < M - 1; i++) { const a = (j * M + i) * 2; idx[k++] = a; idx[k++] = a + 1; idx[k++] = a + 2; idx[k++] = a + 1; idx[k++] = a + 3; idx[k++] = a + 2; }
  let W = 1, H = 1, D = 1, quality = 1, ok = false, A, B, S, C, fb = [], sw = 1, sh = 1;
  const COLOR = `
vec3 pal(float t,float v){ // קרח, אור, אש
 vec3 a=mix(vec3(.05,.30,.62),vec3(.36,.72,.95),v), b=mix(vec3(.62,.86,.97),vec3(.97,.99,1.),v), c=mix(vec3(1.,.70,.22),vec3(1.,.90,.58),v), d=mix(vec3(.86,.20,.02),vec3(1.,.56,.10),v);
 return t<.38?mix(a,b,smoothstep(.0,.38,t)):t<.5?mix(b,mix(vec3(.93,.93,.90),vec3(1.,.99,.96),v),smoothstep(.38,.5,t)):t<.62?mix(mix(vec3(.93,.93,.90),vec3(1.,.99,.96),v),c,smoothstep(.5,.62,t)):mix(c,d,smoothstep(.62,1.,t)); }`;
  const VS = `#version 300 es
layout(location=0) in vec3 p; layout(location=1) in vec3 T; layout(location=2) in vec4 q; uniform vec2 uRes; uniform vec4 uOff; out vec3 vT; out vec4 vq; out float vz;
void main(){ vT=T; vq=q; vz=p.z; vec2 c=(p.xy+uOff.xy)/uRes; gl_Position=vec4(c.x*2.-1.,1.-c.y*2.,clamp(-p.z/1600.,-.98,.98),1.); }`;
  const FS = `#version 300 es
precision highp float; in vec3 vT; in vec4 vq; in float vz; uniform float uFlat; uniform vec2 uM; out vec4 o; ${COLOR}
void main(){ if(uFlat>.5){ o=vec4(vq.y,0.,0.,1.); return; }
 float s=vq.x*smoothstep(1.5,7.,2./max(fwidth(vq.x),1e-3)); vec3 T=normalize(vT); vec3 side=normalize(vec3(-T.y,T.x,0.)+1e-5); vec3 up=normalize(cross(T,side)); if(up.z<0.) up=-up;
 vec3 n=normalize(side*s*.9+up*sqrt(max(1.-s*s*.81,.05)));
 vec3 L=normalize(vec3(-.45+uM.x*.35,-.75+uM.y*.2,.62)), h=normalize(L+vec3(0,0,1));
 float th=dot(T,h), sp=pow(max(1.-th*th,0.),26.), sp2=pow(max(1.-th*th,0.),5.);
 float df=max(dot(n,L),0.);
 vec3 c=pal(vq.y,.08+vq.z*.60+sp2*.42); float lt=smoothstep(.22,.42,vq.y)*(1.-smoothstep(.62,.85,vq.y)); c*=mix(.62,.74,lt)+mix(.46,.26,lt)*df+.10*sp2;
 c*=mix(.80,1.,smoothstep(-260.,120.,vz));
 c+=mix(vec3(.75,.90,1.),vec3(1.,.86,.62),vq.y)*sp*.42*(.4+.6*(1.-s*s));
 float al=sqrt(vq.w); o=vec4(min(c,1.)*al,al); }`;
  const HVS = `#version 300 es
layout(location=0) in vec4 p; layout(location=1) in vec2 q; uniform vec2 uRes; uniform vec4 uOff; out vec4 v; void main(){ v=vec4(q,p.w,1.); vec2 c=(p.xy+uOff.xy)/uRes; gl_Position=vec4(c.x*2.-1.,1.-c.y*2.,clamp(-(p.z+60.)/1600.,-.98,.98),1.); }`;
  const HFS = `#version 300 es
precision highp float; in vec4 v; uniform float uFlat; out vec4 o; ${COLOR}
void main(){ float r=length(v.xy); if(r>1.) discard; if(uFlat>.5){ o=vec4(v.z,0.,0.,1.); return; } float k=clamp(.62-v.y*.32-v.x*.12,0.,1.); float al=clamp((1.-r)/max(fwidth(r),1e-4),0.,1.); o=vec4(min(pal(v.z,k)*(.86+.2*k),1.)*al,al); }`;
  const QVS = `#version 300 es
layout(location=0) in vec2 a; out vec2 uv; void main(){ uv=a*.5+.5; gl_Position=vec4(a,0.,1.); }`;
  const BLUR = `#version 300 es
precision highp float; in vec2 uv; uniform sampler2D uT; uniform vec2 uD; out vec4 o;
void main(){ vec4 s=vec4(0); float w=0.; for(int i=-6;i<=6;i++){ float g=exp(-float(i*i)/14.); s+=texture(uT,uv+uD*float(i))*g; w+=g; } o=s/w; }`;
  const COMP = `#version 300 es
precision highp float; in vec2 uv; uniform sampler2D uT; uniform vec2 uO; out vec4 o;
void main(){ vec4 s=texture(uT,uv+uO); float t=s.r/max(s.a,.02); float a=s.a*.30; vec3 c=mix(vec3(.08,.20,.36),vec3(.42,.20,.05),t); o=vec4(c*a,a); }`;
  function prog(v, f, names) {
    const mk = (t, s) => { const x = gl.createShader(t); gl.shaderSource(x, s); gl.compileShader(x); if (!gl.getShaderParameter(x, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error(gl.getShaderInfoLog(x)); return x; };
    const p = gl.createProgram(); gl.attachShader(p, mk(gl.VERTEX_SHADER, v)); gl.attachShader(p, mk(gl.FRAGMENT_SHADER, f)); gl.linkProgram(p); return { p, ...Object.fromEntries(names.map((n) => [n, gl.getUniformLocation(p, n)])) };
  }
  const attr = (list, stride) => { let o = 0; list.forEach((n, i) => { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, n, gl.FLOAT, false, stride * 4, o * 4); o += n; }); };
  function target() { const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, sw, sh, 0, gl.RGBA, gl.UNSIGNED_BYTE, null); for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v); const f = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0); return { t, f }; }
  function build() {
    A = prog(VS, FS, ['uRes', 'uOff', 'uFlat', 'uM']); B = prog(HVS, HFS, ['uRes', 'uOff', 'uFlat']); S = prog(QVS, BLUR, ['uT', 'uD']); C = prog(QVS, COMP, ['uT', 'uO']);
    A.vao = gl.createVertexArray(); gl.bindVertexArray(A.vao); A.b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, A.b); gl.bufferData(gl.ARRAY_BUFFER, V.byteLength, gl.DYNAMIC_DRAW); attr([3, 3, 4], F);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, idx, gl.STATIC_DRAW);
    B.vao = gl.createVertexArray(); gl.bindVertexArray(B.vao); B.b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, B.b); gl.bufferData(gl.ARRAY_BUFFER, HV.byteLength, gl.DYNAMIC_DRAW); attr([4, 2], 6);
    const hi = new Uint16Array(N * 6); for (let j = 0; j < N; j++) hi.set([0, 1, 2, 1, 3, 2].map((x) => x + j * 4), j * 6); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, hi, gl.STATIC_DRAW);
    S.vao = gl.createVertexArray(); gl.bindVertexArray(S.vao); gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW); attr([2], 2);
    ok = true;
  }
  if (gl) { try { build(); } catch (e) { console.warn(e); } cv.addEventListener('webglcontextlost', (e) => { e.preventDefault(); ok = false; }); cv.addEventListener('webglcontextrestored', () => { fb = []; build(); dispatchEvent(new Event('resize')); }); }
  const c2 = gl ? null : cv.getContext('2d');
  function resize() {
    W = cv.clientWidth; H = cv.clientHeight; D = Math.min(devicePixelRatio || 1, 2, 2700 / Math.max(W, H)) * quality; cv.width = Math.round(W * D); cv.height = Math.round(H * D);
    if (gl) { fb.forEach((x) => { gl.deleteTexture(x.t); gl.deleteFramebuffer(x.f); }); sw = Math.max(2, Math.round(W / 4)); sh = Math.max(2, Math.round(H / 4)); fb = [target(), target()]; gl.bindFramebuffer(gl.FRAMEBUFFER, null); }
  }
  function mesh() {
    for (let j = 0; j < N; j++) {
      const tone = (Math.sin(j * 12.9898) * 43758.5453) % 1, tv = Math.abs(tone);
      for (let i = 0; i < M; i++) {
        const o = (j * M + i) * 5, a = (j * M + Math.max(0, i - 1)) * 5, b = (j * M + Math.min(M - 1, i + 1)) * 5;
        let tx = P[b] - P[a], ty = P[b + 1] - P[a + 1]; const tz = P[b + 2] - P[a + 2], l = Math.hypot(tx, ty) || 1e-4, nx = -ty / l, ny = tx / l, w0 = P[o + 3], w = Math.max(w0, 1.3) / 2, al = Math.min(1, w0 / 1.3);
        const v = (j * M + i) * 2 * F;
        for (let s = 0; s < 2; s++) { const q = v + s * F, d = s ? 1 : -1; V[q] = P[o] + nx * w * d; V[q + 1] = P[o + 1] + ny * w * d; V[q + 2] = P[o + 2]; V[q + 3] = tx; V[q + 4] = ty; V[q + 5] = tz; V[q + 6] = d; V[q + 7] = P[o + 4]; V[q + 8] = tv; V[q + 9] = al; }
      }
      const e = (j * M + M - 1) * 5, r = heads[j]; for (let c = 0; c < 4; c++) { const x = c & 1 ? 1 : -1, y = c & 2 ? 1 : -1; HV.set([P[e] + x * r, P[e + 1] + y * r, P[e + 2], P[e + 4], x, y], (j * 4 + c) * 6); }
    }
  }
  function pass(flat, ox, oy, m) {
    gl.useProgram(A.p); gl.uniform2f(A.uRes, W, H); gl.uniform4f(A.uOff, ox, oy, 0, 0); gl.uniform1f(A.uFlat, flat); gl.uniform2f(A.uM, m[0], m[1]); gl.bindVertexArray(A.vao); gl.drawElements(gl.TRIANGLES, idx.length, gl.UNSIGNED_SHORT, 0);
    gl.useProgram(B.p); gl.uniform2f(B.uRes, W, H); gl.uniform4f(B.uOff, ox, oy, 0, 0); gl.uniform1f(B.uFlat, flat); gl.bindVertexArray(B.vao); gl.drawElements(gl.TRIANGLES, N * 6, gl.UNSIGNED_SHORT, 0);
  }
  function draw(m) {
    if (c2) { c2.setTransform(D, 0, 0, D, 0, 0); c2.clearRect(0, 0, W, H); for (let j = 0; j < N; j++) { const o = j * M * 5; if (P[o + 400 + 3] < 0.05) continue; c2.strokeStyle = P[o + 404] > 0.5 ? '#FF8A1F' : '#4FB3E8'; c2.lineWidth = P[o + 403]; c2.beginPath(); for (let i = 0; i < M; i++) c2.lineTo(P[o + i * 5], P[o + i * 5 + 1]); c2.stroke(); } return; }
    if (!ok) return;
    mesh();
    gl.bindBuffer(gl.ARRAY_BUFFER, A.b); gl.bufferSubData(gl.ARRAY_BUFFER, 0, V); gl.bindBuffer(gl.ARRAY_BUFFER, B.b); gl.bufferSubData(gl.ARRAY_BUFFER, 0, HV);
    gl.clearColor(0, 0, 0, 0); gl.disable(gl.BLEND); gl.disable(gl.DEPTH_TEST);
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb[0].f); gl.viewport(0, 0, sw, sh); gl.clear(gl.COLOR_BUFFER_BIT); pass(1, 0, 0, m);
    gl.useProgram(S.p); gl.bindVertexArray(S.vao); gl.uniform1i(S.uT, 0);
    for (const k of [1, 1.7]) for (const d of [0, 1]) { gl.bindFramebuffer(gl.FRAMEBUFFER, fb[1 - d].f); gl.bindTexture(gl.TEXTURE_2D, fb[d].t); gl.uniform2f(S.uD, d ? 0 : k / sw, d ? k / sh : 0); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, cv.width, cv.height); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.useProgram(C.p); gl.bindTexture(gl.TEXTURE_2D, fb[0].t); gl.uniform1i(C.uT, 0); gl.uniform2f(C.uO, -10 / W, 26 / H); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.enable(gl.SAMPLE_ALPHA_TO_COVERAGE); pass(0, 0, 0, m); gl.disable(gl.SAMPLE_ALPHA_TO_COVERAGE);
  }
  const slower = () => { if (quality > 0.64) { quality *= 0.8; resize(); } };
  return { P, heads, N, M, draw, resize, slower };
})(100, innerWidth < 700 ? 128 : 160);
