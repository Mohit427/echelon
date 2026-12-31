/*
 * The Live city's set: dusk over still water, the vault from the landing page, and three phones standing
 * in front of it. The phones' screens are ordinary HTML drawn by React; this scene only moves them.
 *
 * It adds no meaning. What it does follows the page: a ring locks for each of the agent's questions
 * answered, and the sky takes the colour of the verdict the engine gave.
 */
import * as THREE from "three";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";
import { Reflector } from "three/addons/objects/Reflector.js";

/**
 * @param {object} o
 * @param {HTMLElement} o.host the whole set; the canvas goes first in it
 * @param {HTMLElement} o.focus the space between the side panels, where the phones must fit
 * @param {HTMLElement[]} o.els the three phones
 * @param {() => void} o.onReady the first frames are on screen
 * @param {() => void} o.onFail the scene cannot run well here
 */
export function mountCity({ host, focus, els, onReady, onFail }) {
  const off = new AbortController();
  const V = (x, y, z) => new THREE.Vector3(x, y, z),
    C = (h) => new THREE.Color(h),
    hdr = (h, k) => C(h).multiplyScalar(k);
  const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x)),
    sm = (a, b, x) => {
      x = clamp((x - a) / (b - a));
      return x * x * (3 - 2 * x);
    },
    mix = (a, b, t) => a + (b - a) * t;
  let seed = 7;
  const rnd = () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
  const PEARL = "#ffe2c4",
    RED = "#ff1d18",
    CY = 12.5;

  /* ---------- renderer ---------- */
  const canvas = document.createElement("canvas");
  canvas.className = "city-canvas";
  host.prepend(canvas);
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: "high-performance" });
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.info.autoReset = false;
  const scene = new THREE.Scene(),
    camera = new THREE.PerspectiveCamera(34, 1, 0.3, 4000);
  scene.fog = new THREE.FogExp2(0xffffff, 0.0034);

  /* ---------- sky: one function shared by the dome, the water and the far hills ---------- */
  const S = { uRip: { value: 0 }, uDawn: { value: 0 }, uBad: { value: 1 }, uOut: { value: 0 }, uSun: { value: V(0, 0, -1) }, uT: { value: 0 } };
  const SKY = `
uniform float uDawn;uniform float uBad;uniform vec3 uSun;uniform float uT;
float h2(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
float vn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h2(i),h2(i+vec2(1,0)),f.x),mix(h2(i+vec2(0,1)),h2(i+vec2(1,1)),f.x),f.y);}
float fbm(vec2 p){float a=.5,s=0.;for(int i=0;i<5;i++){s+=a*vn(p);p=p*2.03+7.1;a*=.5;}return s;}
vec3 sky(vec3 d){
  float h=max(d.y,0.);
  vec3 zen=mix(vec3(.010,.012,.050),vec3(.015,.17,.50),uDawn);
  vec3 mid=mix(vec3(.105,.060,.185),vec3(.10,.42,.74),uDawn);
  vec3 hor=mix(vec3(.80,.30,.19),vec3(.80,.70,.58),uDawn);
  zen=mix(zen,vec3(.005,.003,.010),uBad);mid=mix(mid,vec3(.050,.007,.016),uBad);hor=mix(hor,vec3(.30,.018,.020),uBad);
  vec3 c=mix(hor,mid,1.-exp(-h*8.));c=mix(c,zen,1.-exp(-h*2.6));
  float a=max(dot(normalize(vec3(d.x,d.y*1.6,d.z)),normalize(vec3(uSun.x,uSun.y*1.6,uSun.z))),0.);
  c+=(vec3(1.,.36,.16)*pow(a,7.)*.42+vec3(1.,.55,.28)*pow(a,60.)*.8)*(1.-.9*uBad);
  float away=max(-dot(normalize(d.xz+1e-4),normalize(uSun.xz)),0.);
  c=mix(c,c*vec3(.55,.58,.8),away*.55);
  return c;}
`;
  const dome = new THREE.Mesh(
    new THREE.SphereGeometry(2600, 48, 24),
    new THREE.ShaderMaterial({
      uniforms: S,
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      vertexShader: "varying vec3 d;void main(){d=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}",
      fragmentShader:
        SKY +
        `varying vec3 d;void main(){vec3 n=normalize(d);vec3 c=sky(n);
  float h=max(n.y,.0);vec2 p=n.xz/(h+.14);
  float cl=smoothstep(.46,.86,fbm(p*vec2(.55,1.7)+uT*.004));
  float lit=pow(max(dot(n,uSun),0.),3.);
  c=mix(c,mix(vec3(.13,.065,.15),mix(vec3(1.35,.5,.32),vec3(1.5,1.2,1.),uDawn),max(lit,uDawn*.55))*mix(1.,.95,uDawn)*(1.-.7*uBad),cl*.62*smoothstep(.0,.07,h)*smoothstep(.75,.2,h));
  float disc=smoothstep(.99982,.9999,dot(n,uSun));c+=vec3(9.,5.,2.6)*disc*(1.-uBad);
  vec2 g=n.xz/(n.y+.4)*190.;vec2 id=floor(g);float st=step(.988,h2(id))*smoothstep(.32,.0,length(fract(g)-.5));
  c+=st*smoothstep(.16,.5,h)*(1.-uDawn)*.75*(1.-cl);
  c+=(h2(gl_FragCoord.xy)-.5)*.004;gl_FragColor=vec4(c,1.);}`,
    }),
  );
  dome.renderOrder = -10;
  scene.add(dome);

  /* ---------- studio light for the metal ---------- */
  function studio(inside) {
    const s = new THREE.Scene(),
      g = new THREE.SphereGeometry(100, 48, 32);
    s.add(
      new THREE.Mesh(
        g,
        new THREE.ShaderMaterial({
          side: THREE.BackSide,
          vertexShader: "varying vec3 d;void main(){d=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}",
          fragmentShader: inside
            ? "varying vec3 d;void main(){vec3 n=normalize(d);float r=pow(.5+.5*cos(n.z*46.),14.)*smoothstep(.98,.5,abs(n.z));gl_FragColor=vec4(vec3(.016,.017,.030)+vec3(1.,.78,.6)*r*.75+vec3(1.,.75,.55)*pow(max(-n.z,0.),14.)*.7+vec3(.10,.13,.26)*pow(max(n.y,0.),2.),1.);}"
            : "varying vec3 d;void main(){vec3 n=normalize(d);float h=n.y;vec3 c=mix(vec3(1.0,.40,.27),vec3(.13,.09,.22),smoothstep(0.,.3,h));c=mix(c,vec3(.035,.03,.10),smoothstep(.2,.8,h));c=mix(c,vec3(.10,.05,.07),smoothstep(0.02,-.12,h));gl_FragColor=vec4(c,1.);}",
        }),
      ),
    );
    const box = (az, el, w, h, col) => {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: col, side: THREE.DoubleSide }));
      m.position.setFromSphericalCoords(80, Math.PI / 2 - el, az);
      m.lookAt(0, 0, 0);
      s.add(m);
    };
    if (!inside) {
      box(0.75, 0.5, 16, 90, hdr("#c3d0ff", 5));
      box(-0.7, 0.35, 60, 26, hdr("#ffb392", 2.6));
      box(0.1, 1.15, 80, 18, hdr("#e9dcff", 2.4));
      box(2.6, 0.25, 50, 14, hdr("#ff9a76", 5));
      box(-2.2, 0.6, 14, 70, hdr("#ff9f86", 3));
    }
    const p = new THREE.PMREMGenerator(renderer),
      t = p.fromScene(s, 0.015).texture;
    p.dispose();
    return t;
  }
  const envOut = studio(false);
  scene.environment = envOut;

  /* ---------- materials ---------- */
  function brushed() {
    // fine turned lines, long around the ring and tight across it
    const w = 256,
      h = 512,
      d = new Uint8Array(w * h * 4);
    const row = [...Array(h)].map(() => rnd()),
      blot = [...Array(64)].map(() => rnd());
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        const a = blot[((x >> 5) + ((y >> 6) << 3)) & 63],
          v = clamp(0.72 + 0.16 * (row[y] - 0.5) + 0.07 * (row[(y * 7 + (x >> 4)) % h] - 0.5) + 0.1 * (a - 0.5));
        const i = (y * w + x) * 4;
        d[i] = d[i + 1] = d[i + 2] = v * 255;
        d[i + 3] = 255;
      }
    const t = new THREE.DataTexture(d, w, h);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.generateMipmaps = true;
    t.minFilter = THREE.LinearMipmapLinearFilter;
    t.magFilter = THREE.LinearFilter;
    t.anisotropy = 8;
    t.needsUpdate = true;
    return t;
  }
  const streak = brushed(),
    uAO = { value: 1 },
    uOne = { value: 1 };
  function metal(color, rough, { env = envOut, aniso = 0.75, ao = uOne, k = 1, extra, turned = aniso > 0.05 } = {}) {
    const m = new THREE.MeshPhysicalMaterial({
      color,
      metalness: 1,
      roughness: rough,
      roughnessMap: turned ? streak : null,
      envMap: env,
      envMapIntensity: k,
      vertexColors: true,
      anisotropy: aniso,
    });
    m.onBeforeCompile = (s) => {
      s.uniforms.uAO = ao;
      s.fragmentShader = "uniform float uAO;\n" + s.fragmentShader.replace("#include <color_fragment>", "diffuseColor.rgb*=mix(vec3(1.),vColor.rgb,uAO);");
      extra && extra(s);
    };
    m.customProgramCacheKey = () => "m" + (extra ? extra.name : "");
    return m;
  }
  const glow = (h, k) => new THREE.MeshBasicMaterial({ color: hdr(h, k), fog: false });

  /* ---------- geometry helpers ---------- */
  // spin a closed [r,z] outline (counter-clockwise) round z, with crisp edges
  function lathe(P, seg = 160, ao = () => 1) {
    const pos = [],
      nor = [],
      uv = [],
      col = [],
      idx = [];
    let v0 = 0;
    const rm = Math.max(...P.map((p) => p[0])),
      rep = Math.max(1, Math.round(rm * 0.8));
    for (let i = 0; i < P.length; i++) {
      const a = P[i],
        b = P[(i + 1) % P.length];
      let dr = b[0] - a[0],
        dz = b[1] - a[1];
      const L = Math.hypot(dr, dz);
      if (L < 1e-5) continue;
      const nr = dz / L,
        nz = -dr / L,
        base = pos.length / 3;
      for (let j = 0; j <= seg; j++) {
        const t = (j / seg) * Math.PI * 2,
          c = Math.cos(t),
          s = Math.sin(t);
        for (const [p, v] of [
          [a, v0],
          [b, v0 + L],
        ]) {
          pos.push(p[0] * c, p[0] * s, p[1]);
          nor.push(nr * c, nr * s, nz);
          uv.push((j / seg) * rep, v * 0.5);
          const q = ao(p[0], p[1], nr);
          col.push(q, q, q);
        }
      }
      for (let j = 0; j < seg; j++) {
        const k = base + j * 2;
        idx.push(k, k + 2, k + 1, k + 2, k + 3, k + 1);
      }
      v0 += L;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3));
    g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
    g.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
    g.setIndex(idx);
    return g;
  }
  const ringP = (ri, ro, z0, z1, c = 0.07) => [
    [ri + c, z0],
    [ro - c, z0],
    [ro, z0 + c],
    [ro, z1 - c],
    [ro - c, z1],
    [ri + c, z1],
    [ri, z1 - c],
    [ri, z0 + c],
  ];
  const wallAO =
    (zf, d = 0.55, lo = 0.08) =>
    (r, z, nr) =>
      Math.abs(nr) > 0.9 ? mix(lo, 1, sm(zf - d, zf, z)) : 1;
  function white(g) {
    const n = g.attributes.position.count;
    g.setAttribute("color", new THREE.Float32BufferAttribute(new Float32Array(n * 3).fill(1), 3));
    return g;
  }
  function cbox(w, h, d, c = 0.05) {
    const s = new THREE.Shape(),
      x = w / 2 - c,
      y = h / 2 - c;
    s.moveTo(-x, -y);
    s.lineTo(x, -y);
    s.lineTo(x, y);
    s.lineTo(-x, y);
    s.closePath();
    const g = new THREE.ExtrudeGeometry(s, { depth: d - 2 * c, bevelEnabled: true, bevelThickness: c, bevelSize: c, bevelSegments: 1 });
    g.translate(0, 0, -d / 2 + c);
    return white(g);
  }
  const O = new THREE.Object3D();
  function many(g, m, n, f, shadow = true) {
    const I = new THREE.InstancedMesh(g, m, n);
    for (let i = 0; i < n; i++) {
      O.position.set(0, 0, 0);
      O.rotation.set(0, 0, 0);
      O.scale.set(1, 1, 1);
      f(O, i);
      O.updateMatrix();
      I.setMatrixAt(i, O.matrix);
    }
    I.castShadow = I.receiveShadow = shadow;
    I.frustumCulled = false;
    return I;
  }
  const mesh = (g, m, sh = true) => {
    const x = new THREE.Mesh(g, m);
    x.castShadow = x.receiveShadow = sh;
    return x;
  };
  const polar = (o, r, a, z) => {
    o.position.set(r * Math.cos(a), r * Math.sin(a), z);
    o.rotation.z = a;
  };

  /* ================= THE VAULT ================= */
  const vault = new THREE.Group();
  vault.position.y = CY;
  scene.add(vault);
  const outside = new THREE.Group();
  vault.add(outside);
  const mBody = metal("#3a3f52", 0.4, { aniso: 0.35 }),
    mFrame = metal("#666a7b", 0.34),
    mDark = metal("#20212c", 0.32, { aniso: 0 }),
    mSteel = metal("#b9bcc8", 0.25, { aniso: 0 }),
    mBlock = metal("#5a5e70", 0.3, { aniso: 0 }),
    mPlate = metal("#2b2d3a", 0.36, { ao: uAO });
  const seamMat0 = glow(PEARL, 1.5);
  // long body, running back to the open far end
  outside.add(
    mesh(
      lathe(
        [
          [10.4, -106],
          [13.6, -106],
          [14, -105.6],
          [14, -1],
          [13.3, 0.35],
          [12.7, 0.35],
          [12.55, 0.2],
          [10.75, 0.2],
          [10.6, 0.35],
          [10.35, 0.35],
          [10.25, 0.25],
          [10.25, -2.8],
          [9.7, -3],
          [9.7, -106],
        ],
        200,
        (r, z, n) => (n < -0.5 && r < 11 ? mix(0.05, 1, sm(-2, 0.3, z)) : 1),
      ),
      mBody,
    ),
  );
  outside.add(
    mesh(
      lathe(ringP(10.35, 14.25, -0.3, 0.42, 0.12), 200, () => 1),
      mFrame,
    ),
  );
  for (const z of [-14, -32, -50, -68, -86, -104]) outside.add(mesh(lathe(ringP(13.9, 14.7, z - 1, z + 1, 0.2), 160), mFrame));
  for (const z of [-14, -32, -50, -68, -86, -104]) outside.add(mesh(lathe(ringP(14.6, 14.74, z - 0.06, z + 0.06, 0.01), 160), seamMat0, false));
  outside.add(
    many(cbox(1.1, 0.5, 16.4, 0.08), mDark, 60, (o, i) => {
      const a = ((i % 12) / 12) * Math.PI * 2 + 0.13;
      polar(o, 14.05, a, -23 - 18 * Math.floor(i / 12));
    }),
  );
  outside.add(
    many(white(new THREE.CylinderGeometry(0.17, 0.2, 0.16, 12).rotateX(Math.PI / 2)), mSteel, 96, (o, i) => polar(o, 13.55, (i / 96) * Math.PI * 2, 0.48)),
  );
  // inlaid light round the frame
  const seamMat = glow(PEARL, 1);
  const seam = mesh(lathe(ringP(12.98, 13.1, 0.38, 0.45, 0.01), 200), seamMat, false);
  outside.add(seam);
  // hinge
  for (const y of [-4.4, 4.4]) {
    const h = mesh(white(new THREE.CylinderGeometry(1.05, 1.05, 3.4, 40)), mBlock);
    h.position.set(-12.1, y, 1.3);
    outside.add(h);
    for (const e of [-1.75, 1.75]) {
      const c = mesh(white(new THREE.CylinderGeometry(1.2, 1.2, 0.3, 40)), mSteel);
      c.position.set(-12.1, y + e, 1.3);
      outside.add(c);
    }
  }

  const door = new THREE.Group();
  door.position.set(-12.1, 0, 1.3);
  vault.add(door);
  const leaf = new THREE.Group();
  leaf.position.set(12.1, 0, -1.3);
  door.add(leaf);
  leaf.add(
    mesh(
      lathe(
        [
          [0, -2.6],
          [9.3, -2.6],
          [9.55, -2.4],
          [10.05, -0.2],
          [9.9, 0],
          [8.62, 0],
          [8.5, -0.1],
          [8.5, -0.9],
          [0, -0.9],
        ],
        200,
        (r, z, n) => (z < -0.5 && z > -1.5 ? 0.16 : 1),
      ),
      mPlate,
    ),
  );
  leaf.add(many(cbox(1.6, 2.2, 0.8, 0.1), mBlock, 2, (o, i) => o.position.set(-10.2, i ? 4.4 : -4.4, 0.35)));
  // back of the leaf: ribs seen once it swings open
  leaf.add(many(cbox(7.4, 0.6, 0.5, 0.1), mBlock, 8, (o, i) => polar(o, 4.9, (i / 8) * Math.PI * 2, -2.8)));
  leaf.add(mesh(lathe(ringP(7.9, 8.8, -3, -2.5, 0.1), 160), mSteel));
  leaf.add(mesh(lathe(ringP(0.01, 1.7, -3.2, -2.5, 0.15), 80), mSteel));

  // 24 bolts
  const NB = 24,
    bolts = new THREE.InstancedMesh(white(new THREE.CylinderGeometry(0.4, 0.4, 2.5, 32, 1).rotateZ(Math.PI / 2)), mSteel, NB);
  bolts.castShadow = bolts.receiveShadow = true;
  bolts.frustumCulled = false;
  leaf.add(bolts);
  const LIE = [],
    REST = [...Array(NB).keys()].filter((i) => !LIE.includes(i));
  leaf.add(many(cbox(1.15, 1.3, 1.1, 0.13), mBlock, REST.length, (o, i) => polar(o, 9.22, (REST[i] / NB) * Math.PI * 2, 0.5)));
  leaf.add(many(cbox(0.16, 1.42, 1.2, 0.04), mDark, REST.length * 2, (o, i) => polar(o, i % 2 ? 9.0 : 9.44, (REST[i >> 1] / NB) * Math.PI * 2, 0.5)));
  outside.add(many(cbox(1.1, 1.5, 1.2, 0.14), mBlock, NB, (o, i) => polar(o, 11.75, (i / NB) * Math.PI * 2, 0.72)));
  outside.add(many(cbox(0.14, 1.14, 0.98, 0.04), mDark, NB, (o, i) => polar(o, 11.17, (i / NB) * Math.PI * 2, 0.72)));
  const collars = new THREE.InstancedMesh(
    new THREE.TorusGeometry(0.47, 0.045, 10, 48).rotateY(Math.PI / 2),
    new THREE.MeshBasicMaterial({ color: "#fff", fog: false }),
    NB,
  );
  collars.frustumCulled = false;
  for (let i = 0; i < NB; i++) {
    O.scale.set(1, 1, 1);
    O.rotation.set(0, 0, 0);
    polar(O, 11.08, (i / NB) * Math.PI * 2, 0.72);
    O.updateMatrix();
    collars.setMatrixAt(i, O.matrix);
    collars.setColorAt(i, C("#000"));
  }
  outside.add(collars);

  // the five locks, outermost first, then the judge
  const solveV =
    "varying vec3 q;void main(){vec4 p=vec4(position,1.);\n#ifdef USE_INSTANCING\np=instanceMatrix*p;\n#endif\nq=p.xyz;gl_Position=projectionMatrix*modelViewMatrix*p;}";
  const solveF =
    "uniform float p,k,b;varying vec3 q;void main(){float a=abs(atan(q.y,q.x))/3.14159,e=p*1.08-.04;float s=smoothstep(e+.012,e-.012,a);vec3 c=mix(mix(vec3(1.,.76,.55)*b,vec3(1.35,.0,.012),k),vec3(1.,.76,.55)*(b+.9),s*step(.001,p));c+=vec3(5.,3.6,2.4)*exp(-abs(a-e)*34.)*step(.001,p)*step(p,.999);gl_FragColor=vec4(c,1.);}";
  const col = new THREE.Color(),
    RED2 = C("#ff1c22"),
    P0 = hdr(PEARL, 1),
    tint = (red, k) => col.copy(P0).lerp(RED2, red).multiplyScalar(k);
  const RW = [
      [7.0, 8.36],
      [5.7, 6.9],
      [4.4, 5.6],
      [3.1, 4.3],
      [1.85, 3.0],
    ],
    ZF = [0.45, 0.8, 1.15, 1.5, 1.85],
    TH = 1.35;
  const rings = [],
    base = [2.5, -0.55, 4.0, 0.75, -2.1];
  const tone = [
    metal("#7d8090", 0.28, { ao: uAO }),
    metal("#2a2b37", 0.28, { ao: uAO }),
    metal("#a5a6b2", 0.26, { ao: uAO }),
    metal("#1d1922", 0.12, { ao: uAO, aniso: 0.2 }),
    metal("#b4b5c0", 0.25, { ao: uAO }),
  ];
  const HA = Math.PI / 3,
    HW = [0, 0, 0, 0, 0]; // where each lock's window sits on its ring, and half its width
  const clear = (i, n, off = 0) => [...Array(n).keys()].filter((k) => Math.abs(((k + off) / n) * Math.PI * 2 - HA) > HW[i] + 0.03);
  RW.forEach(([ri, ro], i) => {
    const g = new THREE.Group(),
      zf = ZF[i],
      edge = new THREE.ShaderMaterial({ uniforms: { p: { value: 0 }, k: { value: 0 }, b: { value: 1 } }, vertexShader: solveV, fragmentShader: solveF }),
      slit = glow(PEARL, 3);
    // stepped face: raised lip, recessed track, raised lip
    const c = 0.05,
      a = ri + 0.2,
      b = ro - 0.2,
      rz = zf - 0.16;
    g.add(
      mesh(
        lathe(
          [
            [ri + c, zf - TH],
            [ro - c, zf - TH],
            [ro, zf - TH + c],
            [ro, zf - c],
            [ro - c, zf],
            [b, zf],
            [b - 0.05, rz],
            [a + 0.05, rz],
            [a, zf],
            [ri + c, zf],
            [ri, zf - c],
            [ri, zf - TH + c],
          ],
          180,
          wallAO(zf),
        ),
        tone[i],
      ),
    );
    g.add(mesh(lathe(ringP(ro - 0.13, ro - 0.075, zf - 0.03, zf + 0.015, 0.005), 180), edge, false));
    g.add(mesh(lathe(ringP(ro - 0.004, ro + 0.03, zf - TH * 0.62, zf - TH * 0.62 + 0.07, 0.004), 180), edge, false)); // a line round the outside wall
    {
      const n = Math.round(ri * 22);
      g.add(many(new THREE.BoxGeometry(0.085, 0.085, 0.03), edge, n, (o, k) => polar(o, ri + 0.11, (k / n) * Math.PI * 2, zf + 0.01), false));
    } // one bead per copy
    const mid = (ri + ro) / 2,
      w = b - a - 0.14;
    if (i === 0)
      g.add(many(cbox(w, 0.09, 0.2, 0.02), mSteel, clear(0, 150).length, (o, k) => polar(o, mid, (clear(0, 150)[k] / 150) * Math.PI * 2, rz + 0.09)));
    if (i === 1)
      g.add(
        many(cbox(1, 0.045, 0.05, 0.01), mSteel, clear(1, 180).length, (o, k) => {
          k = clear(1, 180)[k];
          const L = k % 15 === 0 ? w : k % 5 === 0 ? w * 0.62 : w * 0.34;
          polar(o, b - 0.08 - L / 2, (k / 180) * Math.PI * 2, rz + 0.03);
          o.scale.x = L;
        }),
      );
    if (i === 2) {
      g.add(
        many(white(new THREE.CylinderGeometry(0.3, 0.32, 0.42, 28).rotateX(Math.PI / 2)), mSteel, clear(2, 20, 0.5).length, (o, k) =>
          polar(o, mid, ((clear(2, 20, 0.5)[k] + 0.5) / 20) * Math.PI * 2, rz + 0.2),
        ),
      );
      g.add(
        many(white(new THREE.CylinderGeometry(0.17, 0.17, 0.44, 6).rotateX(Math.PI / 2)), mDark, clear(2, 20, 0.5).length, (o, k) =>
          polar(o, mid, ((clear(2, 20, 0.5)[k] + 0.5) / 20) * Math.PI * 2, rz + 0.205),
        ),
      );
    }
    let band;
    if (i === 3) {
      band = edge;
      for (const q of [-0.17, 0, 0.17]) g.add(mesh(lathe(ringP(mid + q - 0.018, mid + q + 0.018, rz - 0.01, rz + 0.03, 0.004), 160), band, false));
    }
    if (i === 4)
      g.add(
        many(
          (() => {
            const s = new THREE.Shape(),
              A = 0.42;
            s.absarc(0, 0, b - 0.08, -A, A, false);
            s.absarc(0, 0, a + 0.08, A, -A, true);
            const e = new THREE.ExtrudeGeometry(s, {
              depth: 0.16,
              bevelEnabled: true,
              bevelSize: 0.05,
              bevelThickness: 0.05,
              bevelSegments: 2,
              curveSegments: 20,
            });
            return white(e);
          })(),
          mBlock,
          4,
          (o, k) => {
            o.rotation.z = ((k + 2.5) / 6) * Math.PI * 2;
            o.position.z = rz;
          },
        ),
      );
    // the slit that has to line up
    const well = mesh(cbox(ro - ri - 0.06, 0.42, 0.34, 0.04), mDark);
    well.position.set(mid, 0, zf - 0.08);
    g.add(well);
    const bar = mesh(new THREE.BoxGeometry(ro - ri - 0.02, 0.15, 0.06), slit, false);
    bar.position.set(mid, 0, zf + 0.1);
    g.add(bar);
    leaf.add(g);
    rings.push({ g, edge, slit, band });
  });

  for (const [r, h, k, sd] of [
    [1500, 120, 0.72, 3],
    [1050, 62, 0.5, 11],
  ]) {
    const N = 360,
      p = [],
      ix = [];
    for (let i = 0; i <= N; i++) {
      const a = (i / N) * Math.PI * 2,
        w = Math.sin(a * 5 + sd) * 0.5 + Math.sin(a * 11 + sd * 2) * 0.3 + Math.sin(a * 23 + sd) * 0.16 + Math.sin(a * 61) * 0.06;
      p.push(Math.sin(a) * r, -2, Math.cos(a) * r, Math.sin(a) * r, Math.max(2, h * (0.45 + 0.55 * w)), Math.cos(a) * r);
      if (i < N) ix.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(p, 3));
    g.setIndex(ix);
    scene.add(
      new THREE.Mesh(
        g,
        new THREE.ShaderMaterial({
          uniforms: { ...S, k: { value: k } },
          side: THREE.DoubleSide,
          vertexShader: "varying vec3 w;void main(){w=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}",
          fragmentShader:
            SKY +
            "varying vec3 w;uniform float k;void main(){vec3 d=normalize(w);d.y=.012;vec3 c=sky(normalize(d));float lift=exp(-max(w.y,0.)*.03);gl_FragColor=vec4(mix(mix(vec3(.07,.035,.09),vec3(.24,.2,.3),uDawn),c,mix(k,1.,lift*.8)),1.);}",
        }),
      ),
    );
  }
  const mists = [];
  for (let i = 0; i < 7; i++) {
    const m = new THREE.Mesh(
      new THREE.PlaneGeometry(260, 11),
      new THREE.ShaderMaterial({
        uniforms: { ...S, o: { value: i * 9.7 } },
        transparent: true,
        depthWrite: false,
        vertexShader: "varying vec2 u;void main(){u=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}",
        fragmentShader:
          SKY +
          "varying vec2 u;uniform float o;void main(){float n=fbm(vec2(u.x*9.+o+uT*.012,u.y*1.6+o));float a=smoothstep(.38,.85,n)*smoothstep(0.,.1,u.y)*smoothstep(1.,.15,u.y)*smoothstep(0.,.25,u.x)*smoothstep(1.,.75,u.x);gl_FragColor=vec4(sky(normalize(vec3(uSun.x,.03,uSun.z)))*.72,a*.42);}",
      }),
    );
    m.position.set((rnd() - 0.5) * 120, 5.7, [-190, -22, -60, -110, -170, -230, -300][i]);
    if (i === 0) m.position.x = 70;
    scene.add(m);
    mists.push(m);
  }

  /* ---------- mirrors: still water outside, polished floor inside ---------- */
  let busy = false;
  function mirror(w, h, frag, res) {
    const m = new Reflector(new THREE.PlaneGeometry(w, h), {
      textureWidth: res,
      textureHeight: res,
      clipBias: 0.003,
      multisample: 0,
      shader: {
        name: "M",
        uniforms: { color: { value: null }, tDiffuse: { value: null }, textureMatrix: { value: null } },
        vertexShader:
          "uniform mat4 textureMatrix;varying vec4 u;varying vec3 w;void main(){u=textureMatrix*vec4(position,1.);w=(modelMatrix*vec4(position,1.)).xyz;gl_Position=projectionMatrix*viewMatrix*vec4(w,1.);}",
        fragmentShader: SKY + "uniform sampler2D tDiffuse;varying vec4 u;varying vec3 w;" + frag,
      },
    });
    Object.assign(m.material.uniforms, S);
    m.rotation.x = -Math.PI / 2;
    const f = m.onBeforeRender;
    m.onBeforeRender = (...a) => {
      if (busy) return;
      busy = true;
      const s = renderer.shadowMap.autoUpdate;
      f.apply(m, a);
      renderer.shadowMap.autoUpdate = s;
      busy = false;
    };
    scene.add(m);
    return m;
  }
  const water = mirror(
    5000,
    5000,
    `uniform float uRip;void main(){vec3 v=w-cameraPosition;float D=length(v);vec3 d=v/D;
  float n1=fbm(w.xz*vec2(.16,.5)+uT*vec2(.03,.05)),n2=vn(w.xz*vec2(.9,2.6)-uT*vec2(.1,.16));
  float amp=.012+.05/(1.+D*.02);vec2 q=u.xy/u.w;q.x+=(n1-.5)*amp*.7;q.y+=(n1-.5)*amp*1.5+(n2-.5)*amp*.35;
  float rr=length((w.xz-vec2(0.,12.))*vec2(1.,1.4));q+=uRip*.02*sin(rr*2.1-uT*7.)*exp(-rr*.09)*vec2(.4,1.);
  vec3 c=vec3(0.);float bl=.0045;for(int i=-2;i<=2;i++)c+=texture2D(tDiffuse,q+vec2(0.,float(i)*bl)).rgb;c*=.2;
  float f=.12+.88*pow(1.-clamp(-d.y,0.,1.),3.2);
  c=mix(mix(vec3(.018,.012,.035),vec3(.03,.11,.16),uDawn),c*.86,f);
  vec3 hz=sky(normalize(vec3(d.x,.004,d.z)));c=mix(c,hz,1.-exp(-pow(D*.0012,2.)));
  gl_FragColor=vec4(c,1.);}`,
    1024,
  );

  /* ================= VELMORA ================= */
  const city = new THREE.Group();
  scene.add(city);
  {
    const n = 900,
      g = new THREE.BoxGeometry(1, 1, 1);
    g.translate(0, 0.5, 0);
    const m = new THREE.ShaderMaterial({
      uniforms: S,
      vertexShader:
        "varying vec3 w;varying vec3 n;varying vec3 l;varying vec3 ln;varying float r;void main(){mat3 k=mat3(instanceMatrix);vec4 p=modelMatrix*instanceMatrix*vec4(position,1.);w=p.xyz;l=position*vec3(length(k[0]),length(k[1]),length(k[2]));ln=normal;n=normalize(k*normal);r=fract(instanceMatrix[3][0]*1.73+instanceMatrix[3][2]*.37);gl_Position=projectionMatrix*viewMatrix*p;}",
      fragmentShader:
        SKY +
        `varying vec3 w;varying vec3 n;varying vec3 l;varying vec3 ln;varying float r;void main(){float a=abs(ln.x)>.5?l.z:l.x;vec2 g=vec2(a/1.7,w.y/2.6);vec2 id=floor(g),f=fract(g);float wall=step(abs(n.y),.5);
   vec3 v=normalize(w-cameraPosition),R=reflect(v,n);float glassy=step(.45,r);
   float win=mix(step(.24,f.x)*step(f.x,.76)*step(.26,f.y)*step(f.y,.78),step(.07,f.x)*step(.13,f.y),glassy)*wall;
   float sun=max(dot(n,normalize(vec3(-.72,.42,.55))),0.);
   vec3 stone=mix(vec3(.66,.55,.45),vec3(.78,.74,.70),fract(r*7.));vec3 c=stone*(vec3(.13,.18,.29)+vec3(1.12,.92,.70)*sun);
   vec3 refl=sky(normalize(vec3(R.x,abs(R.y)+.10+.35*fract(r*13.),R.z)))*mix(.42,.72,h2(id+r*9.))+vec3(1.,.8,.55)*sun*.22;
   c=mix(c,refl,win*mix(.72,.9,glassy));c+=win*step(.80,h2(id*1.3+r*37.))*vec3(.85,.46,.16);c*=.72+.28*smoothstep(0.,34.,w.y);
   float on=win*step(.55,h2(id*1.7+r*11.));vec3 night=vec3(.030,.016,.040)*(1.-.4*uBad)+on*mix(vec3(1.,.55,.28),vec3(.95,.10,.07),uBad)*.62;c=mix(night,c,uDawn);
   vec3 d=w-cameraPosition;float D=length(d);
   vec3 hz=sky(normalize(vec3(d.x,8.,d.z)));c=mix(c,hz,1.-exp(-pow(D*.00112,3.)-max(0.,8.-w.y)*.012));gl_FragColor=vec4(c,1.);}`,
    });
    const I = new THREE.InstancedMesh(g, m, n);
    I.frustumCulled = false;
    for (let i = 0; i < n;) {
      const x = (rnd() + rnd() + rnd() - 1.5) * 430,
        z = -440 - rnd() * 300,
        core = Math.exp(-((x - 40) ** 2) / 7000);
      let h = 9 + rnd() * 20 + core * rnd() * rnd() * 120,
        b = 9 + rnd() * 10,
        d = b * (0.7 + rnd() * 0.6),
        y = -0.5;
      const turn = (rnd() - 0.5) * 1.3;
      const tiers = h > 38 ? 3 : h > 24 ? 2 : 1;
      for (let q = 0; q < tiers && i < n; q++) {
        O.position.set(x, y, z);
        O.rotation.set(0, turn, 0);
        const hh = h * (tiers === 1 ? 1 : [0.58, 0.3, 0.12][q]);
        O.scale.set(b, hh, d);
        O.updateMatrix();
        I.setMatrixAt(i++, O.matrix);
        y += hh;
        b *= 0.72;
        d *= 0.72;
      }
    }
    city.add(I);
    const q = new THREE.Mesh(new THREE.BoxGeometry(1100, 3, 380), new THREE.MeshLambertMaterial({ color: "#9db08a", fog: false }));
    q.position.set(0, -0.4, -605);
    city.add(q);
    city.add(many(new THREE.SphereGeometry(0.5, 8, 6), glow("#fff0d8", 1.2), 70, (o, i) => o.position.set(-300 + i * 8.7, 2.6, -413), false));
  }

  /* ================= THE THREE PHONES =================
   Metal bodies and reflections are drawn here. The screens are the page's own HTML: each frame they get
   the same projection as the scene (place), so they sit exactly in the metal and stay clickable. */
  const PX = 0.0243,
    PH = 708 * PX,
    PW = 340 * PX,
    PY = PH / 2 + 0.25,
    METAL = PX * 7;
  function slab(w, h, rad, d, b) {
    const s = new THREE.Shape(),
      x = w / 2 - b,
      y = h / 2 - b,
      q = rad - b;
    s.moveTo(-x + q, -y);
    s.lineTo(x - q, -y);
    s.absarc(x - q, -y + q, q, -Math.PI / 2, 0);
    s.lineTo(x, y - q);
    s.absarc(x - q, y - q, q, 0, Math.PI / 2);
    s.lineTo(-x + q, y);
    s.absarc(-x + q, y - q, q, Math.PI / 2, Math.PI);
    s.lineTo(-x, -y + q);
    s.absarc(-x + q, -y + q, q, Math.PI, Math.PI * 1.5);
    const g = new THREE.ExtrudeGeometry(s, { depth: d - 2 * b, bevelEnabled: true, bevelThickness: b, bevelSize: b, bevelSegments: 5, curveSegments: 24 });
    g.translate(0, 0, -d + b);
    return white(g);
  }
  function mirrorFace(bar) {
    // what the water sees of each screen
    const c = document.createElement("canvas");
    c.width = 170;
    c.height = 354;
    const x = c.getContext("2d"),
      box = (X, Y, w, h, f) => {
        x.fillStyle = f;
        x.beginPath();
        x.roundRect(X, Y, w, h, 8);
        x.fill();
      };
    box(0, 0, 170, 354, "#f2dfe1");
    box(0, 0, 170, 49, bar);
    box(6, 70, 96, 30, "#fff");
    box(6, 108, 120, 30, "#fff");
    box(6, 146, 138, 96, "#fff");
    box(6, 262, 158, 82, "#2b1833");
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  }
  const X0 = [-9.75, 0, 9.75];
  const phones = els.map((el, i) => {
    const g = new THREE.Group();
    g.position.set(X0[i], PY, 9);
    scene.add(g);
    const body = mesh(
      slab(PW + METAL * 2, PH + METAL * 2, 43 * PX + METAL, 0.95, 0.13),
      metal(["#c9a79d", "#a89aae", "#c98f86"][i], 0.24, { aniso: 0, k: 1.25 }),
    );
    g.add(body);
    const band = metal("#2a2230", 0.4, { aniso: 0 });
    for (const y of [PH * 0.36, -PH * 0.36])
      for (const s of [-1, 1]) {
        const m = mesh(new THREE.BoxGeometry(0.03, 0.09, 0.7), band, false);
        white(m.geometry);
        m.position.set(s * (PW / 2 + METAL), y, -0.47);
        g.add(m);
      }
    for (const [y, h] of [
      [3.1, 1.7],
      [1, 1],
    ]) {
      const b = mesh(cbox(0.16, h, 0.3, 0.05), body.material, false);
      b.position.set(PW / 2 + METAL + 0.03, y, -0.47);
      g.add(b);
    }
    const face = new THREE.Mesh(
      new THREE.ShapeGeometry(
        (() => {
          const s = new THREE.Shape(),
            X = PW / 2,
            Y = PH / 2,
            q = 43 * PX;
          s.moveTo(-X + q, -Y);
          s.lineTo(X - q, -Y);
          s.absarc(X - q, -Y + q, q, -Math.PI / 2, 0);
          s.absarc(X - q, Y - q, q, 0, Math.PI / 2);
          s.absarc(-X + q, Y - q, q, Math.PI / 2, Math.PI);
          s.absarc(-X + q, -Y + q, q, Math.PI, Math.PI * 1.5);
          return s;
        })(),
        16,
      ),
      new THREE.MeshBasicMaterial({ map: mirrorFace(["#4a2454", "#7a2338", "#2f2140"][i]), fog: false, toneMapped: false }),
    );
    {
      const p = face.geometry.attributes.position,
        u = face.geometry.attributes.uv;
      for (let k = 0; k < p.count; k++) u.setXY(k, p.getX(k) / PW + 0.5, p.getY(k) / PH + 0.5);
    }
    face.position.z = 0.012;
    g.add(face);
    return { el, g, face, i, f: 0, rise: 0, x: X0[i], z: 8, turn: 0 };
  });
  vault.position.set(0, CY + 3, -4);
  vault.scale.setScalar(1.28);
  leaf.add(
    mesh(lathe(ringP(0.01, 1.72, 1.1, 1.75, 0.12), 90), mSteel),
    mesh(lathe(ringP(1.02, 1.12, 1.72, 1.79, 0.01), 90), seamMat, false),
    mesh(white(new THREE.CylinderGeometry(0.42, 0.5, 0.5, 6).rotateX(Math.PI / 2)).translate(0, 0, 1.9), mDark),
  );

  // the post in flight: its light, its trail and its reflection
  const tile = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ color: "#fff3ea", fog: false, side: THREE.DoubleSide }));
  tile.visible = false;
  scene.add(tile);
  const lampF = new THREE.PointLight("#ffd9b8", 0, 26, 1.4);
  scene.add(lampF);
  const NT = 90,
    trail = new THREE.InstancedMesh(
      new THREE.PlaneGeometry(1, 1),
      new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        vertexShader:
          "varying vec2 u;varying float a;void main(){u=uv-.5;a=instanceMatrix[2][2];mat4 m=instanceMatrix;m[2][2]=1.;gl_Position=projectionMatrix*modelViewMatrix*m*vec4(position,1.);}",
        fragmentShader: "varying vec2 u;varying float a;void main(){float r=length(u)*2.;gl_FragColor=vec4(vec3(1.,.72,.48)*a*pow(max(1.-r,0.),2.)*1.5,1.);}",
      }),
      NT,
    );
  trail.frustumCulled = false;
  scene.add(trail);
  const bits = [...Array(NT)].map(() => ({ p: V(0, -99, 0), life: 0, w: 0 }));
  let bitN = 0;
  const spark = (p, wx, wy, w) => {
    const b = bits[bitN++ % NT];
    b.p.set(p.x + (Math.random() - 0.5) * wx, p.y + (Math.random() - 0.5) * wy, p.z - 0.4);
    b.life = 1;
    b.w = w * (0.35 + Math.random() * 1.3);
  };

  /* ---------- lights ---------- */
  const key = new THREE.DirectionalLight("#ffdccb", 2.2);
  key.position.set(-34, 46, 64);
  key.target.position.set(0, 8, 4);
  scene.add(key, key.target);
  key.castShadow = true;
  key.shadow.mapSize.set(1024, 1024);
  Object.assign(key.shadow.camera, { left: -26, right: 26, top: 26, bottom: -26, near: 10, far: 150 });
  key.shadow.bias = -0.0006;
  key.shadow.normalBias = 0.04;
  const rim = new THREE.DirectionalLight("#ff8a66", 2.2);
  rim.position.set(-20, 14, -90);
  scene.add(rim);
  scene.add(new THREE.HemisphereLight("#8a78b8", "#5a3038", 0.5));

  /* ---------- output, stepping quality down if the machine struggles ---------- */
  const TIERS = [
    { dpr: 1.5, ref: 900, sh: 1 },
    { dpr: 1, ref: 600, sh: 1 },
    { dpr: 0.8, ref: 384, sh: 0 },
    { dpr: 0.6, ref: 256, sh: 0 },
  ];
  let tier = 0,
    W = 1,
    H = 1,
    mid = 0.5,
    wide = 0.6;
  const rt = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: 4 }),
    composer = new EffectComposer(renderer, rt);
  composer.addPass(new RenderPass(scene, camera));
  const bloom = new UnrealBloomPass(new THREE.Vector2(4, 4), 0.34, 0.6, 1.35);
  composer.addPass(bloom);
  composer.addPass(new OutputPass());
  function size() {
    W = Math.max(1, host.clientWidth);
    H = Math.max(1, host.clientHeight);
    const h = host.getBoundingClientRect(),
      f = focus.getBoundingClientRect();
    mid = (f.left + f.width / 2 - h.left) / W;
    wide = f.width;
    const T = TIERS[tier];
    renderer.setPixelRatio(Math.min(devicePixelRatio, T.dpr));
    renderer.setSize(W, H, false);
    composer.setPixelRatio(renderer.getPixelRatio());
    composer.setSize(W, H);
    bloom.enabled = tier < 3;
    water.getRenderTarget().setSize(Math.round(T.ref * Math.min(1.7, W / H)), T.ref);
    renderer.shadowMap.autoUpdate = !!T.sh;
    renderer.shadowMap.needsUpdate = true;
    camera.aspect = W / H;
    camera.setViewOffset(W, H, (0.5 - mid) * W, 0, W, H);
  }
  const ro = new ResizeObserver(size);
  ro.observe(host);
  ro.observe(focus);
  size();
  let mx = 0,
    my = 0,
    px = 0,
    py = 0;
  window.addEventListener(
    "pointermove",
    (e) => {
      mx = e.clientX / innerWidth - 0.5;
      my = e.clientY / innerHeight - 0.5;
    },
    { passive: true, signal: off.signal },
  );

  /* ---------- HTML in the scene ---------- */
  const M = new THREE.Matrix4(),
    VIEW = new THREE.Matrix4(),
    VP = new THREE.Matrix4();
  // a w by h element, scaled k scene units to the pixel, drawn where `world` puts its middle
  function place(el, world, w, h, k) {
    VP.set(W / 2, 0, 0, W / 2, 0, -H / 2, 0, H / 2, 0, 0, 1, 0, 0, 0, 0, 1);
    M.copy(VP)
      .multiply(camera.projectionMatrix)
      .multiply(VIEW)
      .multiply(world)
      .multiply(new THREE.Matrix4().set(k, 0, 0, (-w / 2) * k, 0, -k, 0, (h / 2) * k, 0, 0, 1, 0, 0, 0, 0, 1));
    const e = M.elements,
      n = 1 / e[15];
    el.style.transform = `matrix3d(${[e[0], e[1], 0, e[3], e[4], e[5], 0, e[7], 0, 0, 1 / n, 0, e[12], e[13], 0, e[15]].map((v) => (v * n).toFixed(9)).join(",")})`;
  }
  function at(el, phone) {
    let x = el.offsetWidth / 2,
      y = el.offsetHeight / 2,
      p = el;
    while (p && p !== phone.el) {
      x += p.offsetLeft;
      y += p.offsetTop;
      p = p.offsetParent;
      if (p && p !== phone.el) y -= p.scrollTop;
    }
    return phone.g.localToWorld(V((x - 170) * PX, (354 - clamp(y, 90, 640)) * PX, 0.1));
  }

  /* ---------- what the page asks of the scene ---------- */
  const now = { bad: 0.12, dawn: 0, red: 0, lit: 0.35, rip: 0, dim: 0, cx: 0 },
    want = { ...now };
  let act = 0,
    ringN = 0,
    flash = 0,
    pause = false;
  const MOOD = {
    calm: { bad: 0.12, dawn: 0, red: 0, lit: 0.35, dim: 0 },
    fake: { bad: 0.95, dawn: 0, red: 1, lit: 1, dim: 0 },
    misleading: { bad: 0.52, dawn: 0, red: 0.55, lit: 0.8, dim: 0 },
    looks_real: { bad: 0, dawn: 0.72, red: 0, lit: 1, dim: 0 },
    needs_human: { bad: 0.3, dawn: 0, red: 0, lit: 0.1, dim: 1 },
  };
  const angle = [...base],
    goal = [...base],
    AL = Math.PI,
    near = (a, b) => a + Math.atan2(Math.sin(b - a), Math.cos(b - a));
  const ring = (n) => {
    ringN = n;
    for (let i = 0; i < 5; i++) goal[i] = n > i ? near(angle[i], AL) : near(angle[i], base[i]);
  };
  let flying = null;
  function land() {
    if (!flying) return;
    flying.c.remove();
    flying = null;
    tile.visible = false;
    lampF.intensity = 0;
  }
  // `out`: the post leaves the phone for the vault. Otherwise it lifts off the screen and settles back.
  function fly(out) {
    land();
    const p = phones[act],
      from = p.el.querySelector("[data-post]");
    if (!from) return;
    const c = document.createElement("div"),
      w = from.offsetWidth,
      h = Math.min(from.offsetHeight, 330);
    c.className = "city-fly";
    c.setAttribute("aria-hidden", "true");
    c.inert = true;
    c.style.width = w + "px";
    c.style.height = h + "px";
    for (const n of from.childNodes) c.append(n.cloneNode(true));
    host.append(c);
    c.style.zIndex = "8";
    flying = { c, w, h, t: 0, out, phone: p, p0: at(from, p), D: out ? 2.3 : 2.1 };
  }
  const flyW = new THREE.Object3D();
  flyW.rotation.order = "YXZ";
  function flight(d) {
    const f = flying;
    if (!f) return;
    f.t += d;
    const u = clamp(f.t / f.D);
    let k = PX,
      arc;
    if (f.out) {
      // lift towards you, then up over the phone and into the vault
      const lift = sm(0, 0.34, u),
        go = Math.pow(clamp((u - 0.4) / 0.6), 2.2);
      arc = lift * (1 - go);
      flyW.position.set(
        mix(f.p0.x, 0, go * 0.9),
        f.p0.y + lift * 1.4 + Math.sin(Math.PI * go) * 8 + go * (vault.position.y - f.p0.y),
        mix(f.p0.z + lift * 4.6, vault.position.z + 4, go),
      );
      flyW.rotation.set(-0.12 * arc - go * 0.5, mix(f.phone.g.rotation.y, 0, lift) + go * 1.1, -0.05 * arc);
      k = PX * (1 + 0.12 * lift);
      f.c.style.opacity = String(1 - sm(0.93, 1, u));
      if (go > 0.52) f.c.style.zIndex = "1";
      if (u >= 1) {
        flash = 1;
        for (let i = 0; i < 26; i++) spark(V(0, vault.position.y, vault.position.z + 6), 16, 16, 2.2);
      }
    } else {
      arc = sm(0, 0.3, u) * (1 - sm(0.68, 1, u));
      flyW.position.set(f.p0.x, f.p0.y + arc * 0.7, f.p0.z + arc * 4.4);
      flyW.rotation.set(-0.1 * arc, f.phone.g.rotation.y + Math.sin(u * Math.PI * 2) * 0.13 * arc, -0.03 * arc);
      k = PX * (1 + 0.1 * arc);
    }
    flyW.updateMatrix();
    place(f.c, flyW.matrix, f.w, f.h, k);
    tile.visible = true;
    tile.position.copy(flyW.position);
    tile.position.z -= 0.08;
    tile.rotation.copy(flyW.rotation);
    tile.scale.set(f.w * k * 0.97, f.h * k * 0.95, 1);
    lampF.position.copy(flyW.position);
    lampF.position.z -= 1.5;
    lampF.intensity = arc * 90 + (f.out ? 40 * u : 0);
    if (arc > 0.08 || (f.out && u > 0.4)) for (let i = 0; i < 2; i++) spark(flyW.position, f.w * k, f.h * k, 1);
    if (u >= 1) land();
  }

  let key0 = "";
  function show({ round, beat, active, call, playing }) {
    pause = !playing;
    const id = round + ":" + beat;
    if (id === key0) return;
    const first = key0 === "",
      same = key0.startsWith(round + ":"),
      step = same && beat === Number(key0.split(":")[1]) + 1;
    key0 = id;
    if (act !== active || !same) {
      land();
      if (!first) now.rip = 1;
    }
    act = active;
    Object.assign(want, MOOD[beat >= 9 && call ? call : "calm"]);
    ring(beat >= 9 ? 5 : Math.max(0, beat - 4));
    // Pictures change the post's height a moment after it appears, so wait for that before lifting it.
    clearTimeout(show.t);
    if (step && beat === 3) show.t = setTimeout(() => fly(false), 650);
    else if (step && beat === 5) fly(true);
    else if (beat >= 9) {
      land();
      flash = 0.8;
      now.rip = 1;
    }
  }

  const col3 = new THREE.Color(),
    RED3 = C("#ff2a22");
  let clock = 0;
  function pose(ms) {
    const dt = ms / 1000,
      k = (t) => 1 - Math.exp(-ms / t);
    clock += dt;
    const T = clock;
    S.uT.value = T;
    for (const n of ["bad", "dawn", "red", "lit", "dim"]) now[n] += (want[n] - now[n]) * k(620);
    now.rip *= Math.exp(-ms / 1500);
    flash *= Math.exp(-ms / 420);
    now.cx += ((act - 1) * 0.75 - now.cx) * k(760);
    px += (mx - px) * k(300);
    py += (my - py) * k(300);
    // near enough that the phone in front fills the height, far enough that all three fit between the panels
    const d = Math.max(33.6, 29.4 / ((0.6114 * wide) / H));
    camera.position.set(now.cx + px * 2.2 + Math.sin(T * 0.21) * 0.22, 8.2 - py * 1.2, 12 + d);
    camera.lookAt(now.cx * 0.9, 8.75, 10);
    camera.updateMatrixWorld();
    camera.updateProjectionMatrix();
    VIEW.copy(camera.matrixWorldInverse);
    S.uBad.value = now.bad;
    S.uDawn.value = now.dawn;
    S.uRip.value = now.rip;
    S.uSun.value.set(-0.12, mix(0.035, 0.075, now.dawn), -1).normalize();
    scene.fog.color.set("#b06a5e").lerp(col3.set("#3a0d14"), now.bad).lerp(col3.set("#dfe3ee"), now.dawn);
    key.intensity = mix(2.2, 1.1, now.bad) + now.dawn * 1.2;
    rim.intensity = mix(2.4, 1.2, now.bad);
    rim.color.set("#ff8a66").lerp(RED3, now.red);
    rings.forEach((r, i) => {
      angle[i] += (goal[i] - angle[i]) * k(330);
      r.s = (r.s || 0) + ((ringN > i ? 1 : 0) - (r.s || 0)) * k(420);
      r.g.rotation.z = angle[i] + Math.sin(T * 0.13 + i * 1.9) * 0.07 * (1 - r.s);
      const lit = mix(mix(0.28, 0.9, r.s), 1.25 * now.lit + 0.3, 0.5) * (1 - 0.7 * now.dim) + flash * 1.6;
      r.edge.uniforms.b.value = lit;
      r.edge.uniforms.k.value = now.red;
      tint(now.red, mix(1.1, 3.2, r.s) * (1 - 0.75 * now.dim) + flash * 3);
      r.slit.color.copy(col);
    });
    tint(now.red, mix(0.5, 1.5, now.lit) * (1 - 0.6 * now.dim) + flash * 2);
    seamMat.color.copy(col);
    for (let i = 0; i < NB; i++) {
      tint(now.red, (0.2 + 1.5 * now.lit) * (1 - 0.8 * now.dim) + flash);
      collars.setColorAt(i, col);
    }
    collars.instanceColor.needsUpdate = true;
    // the phones rise out of the water one after another; the one in use steps forward and faces you
    phones.forEach((p) => {
      const on = p.i === act,
        side = p.i - 1;
      p.rise += ((T > 0.35 + p.i * 0.28 ? 1 : 0) - p.rise) * k(480);
      p.f += ((on ? 1 : 0) - p.f) * k(430);
      const push = act === 1 ? side * 0.55 : on ? -side * 0.35 : (p.i - act) * 0.35; // the others make room
      p.x += (X0[p.i] + push - p.x) * k(520);
      p.g.position.set(
        p.x,
        PY + Math.sin(T * 0.5 + p.i * 2.1) * 0.07 + p.f * 0.25 - (1 - p.rise) * (PH + 2),
        mix(7.4, 14.2, p.f) + Math.sin(Math.PI * p.f) * 1.2,
      );
      p.g.rotation.set(0, mix(clamp(act - p.i, -1, 1) * 0.36, -side * 0.05, p.f) + px * 0.05, 0);
      p.g.updateMatrixWorld();
      M.copy(p.g.matrixWorld);
      place(p.el, new THREE.Matrix4().copy(p.g.matrixWorld).multiply(new THREE.Matrix4().makeTranslation(0, 0, 0.03)), 340, 708, PX);
      p.el.style.zIndex = on ? "5" : String(4 - Math.abs(p.i - act));
      const under = clamp((-(p.g.position.y - PH / 2) + 0.02) / PH);
      p.el.style.visibility = under > 0.985 ? "hidden" : "visible";
      p.el.style.clipPath = under > 0 ? `inset(0 0 ${(under * 100).toFixed(2)}% 0 round 43px 43px 0 0)` : "";
      p.face.material.color.set("#fff").lerp(RED3, now.red * 0.35 * p.f);
    });
    if (!pause || flying?.out) flight(dt);
    else if (flying) flight(0);
    bits.forEach((b, i) => {
      b.life = Math.max(0, b.life - ms / 950);
      b.p.y += ms * 0.0006;
      O.position.copy(b.p);
      O.rotation.set(0, 0, 0);
      O.scale.set(b.w, b.w, Math.max(0.0001, b.life));
      O.updateMatrix();
      trail.setMatrixAt(i, O.matrix);
    });
    trail.instanceMatrix.needsUpdate = true;
  }
  let last = 0,
    acc = 0,
    cnt = 0,
    warm = 0,
    raf = 0,
    before = null,
    capped = false;
  function frame(t) {
    raf = requestAnimationFrame(frame);
    if (document.hidden) {
      last = 0;
      return;
    }
    const raw = last ? t - last : 16;
    last = t;
    pose(Math.min(raw, 120));
    composer.render(raw / 1000);
    if (++warm === 2) onReady();
    if (warm > 50 && raw < 1500) {
      acc += raw;
      if (++cnt === 50) {
        const ms = acc / cnt;
        acc = cnt = 0;
        if (ms > 90 && tier === 3) return onFail();
        // Many browsers hold 30 frames a second on battery: if lower quality changes nothing, take it back.
        if (ms > 26 && !capped) {
          if (before && ms < 36 && ms > before.ms * 0.92) {
            tier = before.tier;
            capped = true;
            size();
          } else if (tier < 3) {
            before = { ms, tier: before?.tier ?? tier };
            tier++;
            size();
          }
          warm = 3;
        }
      }
    }
  }
  raf = requestAnimationFrame(frame);

  return {
    show,
    unmount() {
      cancelAnimationFrame(raf);
      clearTimeout(show.t);
      off.abort();
      ro.disconnect();
      land();
      for (const el of els) for (const p of ["transform", "zIndex", "visibility", "clipPath"]) el.style[p] = "";
      scene.traverse((o) => {
        o.geometry?.dispose();
        for (const m of [o.material].flat())
          if (m) {
            for (const v of Object.values(m)) if (v?.isTexture) v.dispose();
            m.dispose();
          }
      });
      water.dispose();
      composer.dispose();
      rt.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
      canvas.remove();
    },
  };
}
