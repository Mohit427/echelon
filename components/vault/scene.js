/*
 * The Vault: the 3D scene behind the landing page.
 *
 * A rumour says Velmora will lose power for 72 hours. Scrolling flies through that
 * city to a vault, whose locks each work out one part of the case; the door opens,
 * and the hall leads out to the same city with its lights on.
 *
 * The page's text is ordinary HTML. Each block carries data-s, its place on the
 * scene's timeline (0 to 24), and `pose(s, t)` draws the scene at any place on it.
 * Every number the puzzles use comes from data/vault-story.json (npm run data:vault).
 */
import * as THREE from "three";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";
import { Reflector } from "three/addons/objects/Reflector.js";
import story from "@/data/vault-story.json";

/**
 * @param {object} o
 * @param {HTMLElement} o.root the landing page, holding the [data-s] text blocks
 * @param {HTMLElement} o.host where the canvas goes
 * @param {boolean[]} o.results one entry per test story: did Echelon abstain on it?
 * @param {string} o.sure how sure the judge is, as the page says it
 * @param {string} o.face CSS family for Latin lettering
 * @param {string} o.hindi CSS family for Hindi lettering
 * @param {number | null} o.still draw this one place on the timeline and hold it
 * @param {() => void} o.onReady the first frames are on screen
 * @param {() => void} o.onFail the scene cannot run well here
 * @returns {() => void} removes everything again
 */
export function mountVault({ root, host, results, sure, face: FACE, hindi: HINDI, still, onReady, onFail }) {
  let dead = false;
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
  const frozen = still;
  const PEARL = "#ffe2c4",
    RED = "#ff1d18",
    CY = 12.5;

  /* ---------- renderer ---------- */
  const canvas = document.createElement("canvas");
  canvas.className = "vault-stage";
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
  const S = { uDawn: { value: 0 }, uBad: { value: 1 }, uOut: { value: 0 }, uSun: { value: V(0, 0, -1) }, uT: { value: 0 } };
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
  const envOut = studio(false),
    envIn = studio(true);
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
      s.fragmentShader =
        "uniform float uAO;\n" + s.fragmentShader.replace("#include <color_fragment>", "diffuseColor.rgb*=mix(vec3(1.),vColor.rgb,uAO);");
      extra?.(s);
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
    many(white(new THREE.CylinderGeometry(0.17, 0.2, 0.16, 12).rotateX(Math.PI / 2)), mSteel, 96, (o, i) =>
      polar(o, 13.55, (i / 96) * Math.PI * 2, 0.48),
    ),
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
        (r, z) => (z < -0.5 && z > -1.5 ? 0.16 : 1),
      ),
      mPlate,
    ),
  );
  leaf.add(many(cbox(1.6, 2.2, 0.8, 0.1), mBlock, 2, (o, i) => o.position.set(-10.2, i ? 4.4 : -4.4, 0.35)));
  // back of the leaf: ribs seen once it swings open
  leaf.add(many(cbox(7.4, 0.6, 0.5, 0.1), mBlock, 8, (o, i) => polar(o, 4.9, (i / 8) * Math.PI * 2, -2.8)));
  leaf.add(mesh(lathe(ringP(7.9, 8.8, -3, -2.5, 0.1), 160), mSteel));
  leaf.add(mesh(lathe(ringP(0.01, 1.7, -3.2, -2.5, 0.15), 80), mSteel));

  // a curved plate: r0..r1 across, a0..a1 round, uv running left to right for a reader outside the ring
  function plate(r0, r1, a0, a1, d = 0.05, n = 48) {
    const p = [],
      u = [],
      no = [],
      ix = [],
      quad = (A, B, C2, D, N) => {
        const k = p.length / 3;
        for (const [q, uv] of [A, B, C2, D]) {
          p.push(...q);
          u.push(...uv);
          no.push(...N);
        }
        ix.push(k, k + 1, k + 2, k, k + 2, k + 3);
      };
    const P3 = (rr, a, z) => [rr * Math.cos(a), rr * Math.sin(a), z];
    for (let i = 0; i < n; i++) {
      const x0 = i / n,
        x1 = (i + 1) / n,
        A = mix(a1, a0, x0),
        B = mix(a1, a0, x1),
        m = (A + B) / 2;
      quad([P3(r0, A, d), [x0, 0]], [P3(r0, B, d), [x1, 0]], [P3(r1, B, d), [x1, 1]], [P3(r1, A, d), [x0, 1]], [0, 0, 1]);
      quad([P3(r1, A, d), [0, 0]], [P3(r1, B, d), [0, 0]], [P3(r1, B, 0), [0, 0]], [P3(r1, A, 0), [0, 0]], [Math.cos(m), Math.sin(m), 0]);
      quad([P3(r0, A, 0), [0, 0]], [P3(r0, B, 0), [0, 0]], [P3(r0, B, d), [0, 0]], [P3(r0, A, d), [0, 0]], [-Math.cos(m), -Math.sin(m), 0]);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(p, 3));
    g.setAttribute("normal", new THREE.Float32BufferAttribute(no, 3));
    g.setAttribute("uv", new THREE.Float32BufferAttribute(u, 2));
    g.setIndex(ix);
    return white(g);
  }
  function lettering(w, h, draw) {
    const c = document.createElement("canvas");
    c.width = w;
    c.height = h;
    const x = c.getContext("2d"),
      tx = new THREE.CanvasTexture(c);
    tx.wrapS = THREE.RepeatWrapping;
    tx.anisotropy = 8;
    const go = () => {
      x.fillStyle = "#000";
      x.fillRect(0, 0, w, h);
      x.fillStyle = "#fff";
      x.textAlign = "center";
      x.textBaseline = "middle";
      draw(x, w, h);
      tx.needsUpdate = true;
    };
    go();
    document.fonts
      .load(`800 40px ${FACE}`, "A")
      .then(() => !dead && go())
      .catch(() => {});
    return tx;
  }
  const lit = (map) =>
    new THREE.MeshStandardMaterial({
      color: "#17141d",
      metalness: 0.6,
      roughness: 0.62,
      envMap: envOut,
      envMapIntensity: 0.35,
      emissive: "#fff",
      emissiveMap: map,
    });
  // 24 bolts
  const NB = 24,
    bolts = new THREE.InstancedMesh(white(new THREE.CylinderGeometry(0.4, 0.4, 2.5, 32, 1).rotateZ(Math.PI / 2)), mSteel, NB);
  bolts.castShadow = bolts.receiveShadow = true;
  bolts.frustumCulled = false;
  leaf.add(bolts);
  const LIE = [8, 7, 6, 5],
    REST = [...Array(NB).keys()].filter((i) => !LIE.includes(i));
  leaf.add(many(cbox(1.15, 1.3, 1.1, 0.13), mBlock, REST.length, (o, i) => polar(o, 9.22, (REST[i] / NB) * Math.PI * 2, 0.5)));
  leaf.add(many(cbox(0.16, 1.42, 1.2, 0.04), mDark, REST.length * 2, (o, i) => polar(o, i % 2 ? 9.0 : 9.44, (REST[i >> 1] / NB) * Math.PI * 2, 0.5)));
  // what each post says on one side of its barrel, and what it really says on the other
  const barrels = [
    ["72-HOUR", "POWER CUT"],
    ["LEAKED", "MEMO"],
    ["72 घंटे", "बिजली बंद"],
    ["3-DAY", "SHUTDOWN"],
  ].map((w, k) => {
    const tx = lettering(2048, 1150, (x, W2, H2) => {
      const face = (u, a, b) => {
        x.save();
        x.translate(u * W2, H2 / 2);
        x.rotate(Math.PI / 2);
        x.font = `800 215px ${FACE},${HINDI},Arial`;
        x.fillText(a, 0, -112, H2 * 0.86);
        x.fillText(b, 0, 122, H2 * 0.86);
        x.restore();
      };
      x.fillStyle = "#fff";
      face(0.25, ...w);
      face(0.75, "72-HOUR", "BLACKOUT");
    });
    const c = new THREE.Mesh(new THREE.CylinderGeometry(0.66, 0.66, 2.06, 96, 1, true).rotateZ(Math.PI / 2), lit(tx)),
      h = new THREE.Group();
    polar(h, 9.22, (LIE[k] / NB) * Math.PI * 2, 0.6);
    h.rotation.z -= Math.PI / 2;
    h.add(c);
    for (const e of [-1, 1]) {
      const d = mesh(white(new THREE.CylinderGeometry(0.72, 0.72, 0.1, 64).rotateZ(Math.PI / 2)), mSteel);
      d.position.x = e * 1.07;
      h.add(d);
      const y = mesh(cbox(0.09, 1.5, 0.9, 0.03), mBlock);
      y.position.set(e * 1.17, 0, -0.3);
      h.add(y);
    }
    leaf.add(h);
    return c;
  });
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
  const DIG0 = 0,
    DIGS = -1;
  const HA = Math.PI / 3,
    HW = [0.325, 0.36, 0.4, 0.6, 0.95]; // where each lock's window sits on its ring, and half its width
  const clear = (i, n, off = 0) => [...Array(n).keys()].filter((k) => Math.abs(((k + off) / n) * Math.PI * 2 - HA) > HW[i] + 0.03);
  RW.forEach(([ri, ro], i) => {
    const g = new THREE.Group(),
      zf = ZF[i],
      edge = new THREE.ShaderMaterial({
        uniforms: { p: { value: 0 }, k: { value: 0 }, b: { value: 1 } },
        vertexShader: solveV,
        fragmentShader: solveF,
      }),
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

  /* ---------- what each lock works out, on the ring itself. Numbers are Echelon's own findings on this story ---------- */
  const mWell = metal("#15131b", 0.5, { aniso: 0 }),
    PZ = [],
    PIN = new THREE.BoxGeometry(1, 1, 1);
  const inst = (g, n) => {
    const I = new THREE.InstancedMesh(g, new THREE.MeshBasicMaterial({ color: "#fff", fog: false }), n);
    I.frustumCulled = false;
    for (let i = 0; i < n; i++) I.setColorAt(i, C("#000"));
    return I;
  };
  const put = (I, k, a, rr, z, w, h, d, c) => {
    O.rotation.set(0, 0, a);
    O.scale.set(h, w, d);
    O.position.set(rr * Math.cos(a), rr * Math.sin(a), z);
    O.updateMatrix();
    I.setMatrixAt(k, O.matrix);
    I.setColorAt(k, c);
  };

  RW.forEach(([ri, ro], i) => {
    const g = new THREE.Group();
    g.rotation.z = HA;
    const a = ri + 0.2,
      b = ro - 0.2,
      z = ZF[i] - 0.16,
      w = HW[i];
    rings[i].g.add(g);
    const bed = mesh(plate(a + 0.02, b - 0.02, -w, w, 0.05, 64), mWell);
    bed.position.z = z;
    g.add(bed);
    for (const e of [-1, 1]) {
      const c = mesh(cbox(b - a + 0.16, 0.12, 0.3, 0.03), mSteel);
      polar(c, (a + b) / 2, e * (w + 0.012), z + 0.13);
      g.add(c);
    }
    const lo = a + 0.07,
      hi = b - 0.07,
      up = z + 0.05;
    if (i === 0) {
      // four bands of one line of type; they slide until every copy reads the same
      const N = 5,
        H = (hi - lo) / N,
        bands = [];
      for (let k = 0; k < N; k++) {
        const tx = lettering(2048, 384, (x, W2, H2) => {
          x.font = `800 290px ${FACE},Arial`;
          x.fillText("72-HOUR BLACKOUT", W2 / 2, H2 / 2 + 14, W2 * 0.94);
        });
        const m = mesh(plate(lo + k * H + 0.008, lo + (k + 1) * H - 0.008, -w + 0.02, w - 0.02, 0.07 + 0.012 * (k % 2), 64), lit(tx));
        m.position.z = up;
        const uv = m.geometry.attributes.uv;
        for (let q = 0; q < uv.count; q++)
          if (q % 12 < 4) uv.setY(q, (k + uv.getY(q)) / N);
          else uv.setXY(q, 0, 0);
        g.add(m);
        bands.push(m);
      }
      const off = [0.31, -0.22, 0.42, -0.37, 0.17];
      PZ.push((q, k, red) =>
        bands.forEach((m, n) => {
          const e = sm(n * 0.12, 0.5 + n * 0.12, q);
          m.material.emissiveMap.offset.x = off[n] * (1 - e);
          m.material.emissive.copy(tint(red, k * mix(0.8, 1.25, e)));
        }),
      );
    }
    if (i === 1) {
      // the picture's fingerprint as a key; four archive photos are tried against it
      const nib = (h) => [...h].map((c) => parseInt(c, 16)),
        card = nib(story.pictureHash),
        arch = story.archiveHashes.map(nib),
        n = 16,
        I = inst(PIN, n * 2 + 4),
        T = hi - lo;
      g.add(I);
      PZ.push((q, k, red) => {
        const st = q * 4.6,
          j = Math.min(3, Math.floor(st)),
          u = st - j,
          press = st >= 4 ? 0 : sm(0.0, 0.38, u) * (1 - sm(0.72, 0.98, u));
        for (let e = 0; e < n; e++) {
          const ang = mix(w - 0.06, -w + 0.06, (e + 0.5) / n),
            cu = 0.1 + (card[e] / 15) * 0.52 * T,
            need = T - cu,
            h = 0.05 + (arch[j][e] / 15) * 0.52 * T,
            wd = ((2 * w - 0.12) / n) * 6.3 * 0.62,
            miss = Math.abs(h - need + 0.03) > 0.075,
            H = mix(0.05, Math.min(h, need - 0.012), press);
          put(I, e, ang, hi - cu / 2, up + 0.07, wd, cu, 0.14, tint(0, k * 0.62));
          put(I, n + e, ang, lo + H / 2, up + 0.07, wd, H, 0.14, tint(miss ? 1 : 0, (miss ? 1.5 : 0.8) * press * k + 0.05));
        }
        for (let e = 0; e < 4; e++) {
          const gone = sm(e + 0.7, e + 0.95, st);
          put(
            I,
            n * 2 + e,
            -w - 0.075,
            mix(lo + 0.12, hi - 0.12, e / 3),
            z + 0.3,
            0.09,
            0.09,
            0.05,
            tint(1 - gone * (1 - red), k * mix(1.6, 0.25, gone * red)),
          );
        }
        I.instanceMatrix.needsUpdate = I.instanceColor.needsUpdate = true;
      });
    }
    if (i === 2) {
      // counter wheels: the rumour's 72 hours roll back to the 2 that were planned
      const dig = lettering(2560, 256, (x, W2, H2) => {
        x.font = `800 218px ${FACE},Arial`;
        for (let d = 0; d < 10; d++) {
          x.save();
          x.translate(((d + 0.5) * W2) / 10, H2 / 2);
          x.rotate(Math.PI / 2);
          x.fillText(d, 0, 10);
          x.restore();
        }
      });
      const R0 = 0.62,
        wh = [0, 1].map((k) => {
          const m = lit(dig),
            c = new THREE.Mesh(new THREE.CylinderGeometry(R0, R0, 0.6, 80, 1, true), m);
          c.geometry.rotateZ(Math.PI / 2);
          const hold = new THREE.Group();
          polar(hold, (a + b) / 2, 0.265 - k * 0.135, z - 0.2);
          hold.rotation.z -= Math.PI / 2;
          hold.add(c);
          for (const e of [-1, 1]) {
            const d = mesh(white(new THREE.CylinderGeometry(R0 + 0.035, R0 + 0.035, 0.03, 64).rotateZ(Math.PI / 2)), mSteel);
            d.position.x = e * 0.315;
            hold.add(d);
          }
          g.add(hold);
          return c;
        });
      const word = lettering(1024, 400, (x, W2, H2) => {
        x.font = `800 250px ${FACE},Arial`;
        x.fillText("HOURS", W2 / 2, H2 / 2 + 12, W2 * 0.94);
      });
      const hw = mesh(plate(lo + 0.06, hi - 0.06, -0.36, 0.03, 0.1, 40), lit(word));
      hw.position.z = up;
      g.add(hw);
      PZ.push((q, k, red) => {
        const e = q <= 0 ? 0 : q >= 1 ? 1 : q * q * (3 - 2 * q),
          v = mix(7, 0, e),
          u = mix(12, 2, e);
        [v, u].forEach((d, n) => {
          wh[n].rotation.x = wheel(d);
          wh[n].material.emissive.copy(tint(red, k * 1.15));
        });
        hw.material.emissive.copy(tint(red, k * 0.95));
      });
    }
    if (i === 3) {
      // 38 pins, one per account in the order they joined in; each drops to its age
      const A = story.accountAges,
        n = A.length,
        I = inst(PIN, n * 2),
        T = hi - lo;
      g.add(I);
      PZ.push((q, k, red) => {
        for (let e = 0; e < n; e++) {
          const ang = mix(w - 0.05, -w + 0.05, (e + 0.5) / n),
            yng = A[e] < 30,
            d = sm((e / n) * 0.62, (e / n) * 0.62 + 0.3, q),
            H = mix(T * 0.97, yng ? T * (0.12 + (0.1 * (A[e] - 15)) / 6) : T * (0.62 + (0.34 * (A[e] - 400)) / 2600), d),
            bad2 = yng ? d * red : 0;
          put(I, e, ang, lo + H / 2, up + 0.06, 0.055, H, 0.1, tint(bad2, k * (yng ? mix(0.13, 1.5, d) : mix(0.13, 0.6, d)) * mix(1.2, 1, red)));
          put(I, n + e, ang, lo + H, up + 0.09, 0.066, 0.045, 0.16, tint(bad2, k * mix(0.5, yng ? 2.2 : 1.5, d)));
        }
        I.instanceMatrix.needsUpdate = I.instanceColor.needsUpdate = true;
      });
    }
    if (i === 4) {
      // 78 posts: scattered they look like a crowd; put each at its real minute and they stack into waves
      const B = story.postsPerBin,
        bt = [];
      B.forEach((c, x) => {
        for (let y = 0; y < c; y++) bt.push([x, y]);
      });
      const n = bt.length,
        I = inst(PIN, n),
        T = hi - lo,
        mixd = bt.map((_, e) => (e * 37) % n);
      g.add(I);
      PZ.push((q, k, red, T2) => {
        for (let e = 0; e < n; e++) {
          const [x, y] = bt[e],
            m = mixd[e],
            d = sm((m / n) * 0.4, (m / n) * 0.4 + 0.55, q),
            a0 = mix(w - 0.08, -w + 0.08, (m + 0.5) / n),
            a1 = mix(w - 0.08, -w + 0.08, (x + 0.5) / 30),
            r0 = lo + T * (0.2 + 0.6 * ((e * 0.618) % 1)) + Math.sin(T2 * 1.3 + m) * 0.02,
            r1 = lo + 0.02 + ((y + 0.5) * T) / 16.6;
          const wave = B[x] > 5 ? 1 : 0;
          put(
            I,
            e,
            mix(a0, a1, d),
            mix(r0, r1, d),
            up + 0.06 + (1 - d) * 0.05,
            0.1,
            0.031,
            0.09,
            tint(red * mix(0.0, wave, d), k * mix(0.75, wave ? 1.5 : 0.45, d)),
          );
        }
        I.instanceMatrix.needsUpdate = I.instanceColor.needsUpdate = true;
      });
    }
  });
  const wheel = (d) => DIG0 - ((d + 0.5) / 10) * Math.PI * 2 * DIGS;
  const hub = new THREE.Group(),
    hz = 2.25,
    hubMat = glow(PEARL, 3);
  leaf.add(hub);
  hub.add(
    mesh(
      lathe(
        [
          [0, hz - 1.7],
          [1.6, hz - 1.7],
          [1.72, hz - 1.6],
          [1.72, hz - 0.1],
          [1.62, hz],
          [1.2, hz],
          [1.12, hz - 0.1],
          [0, hz - 0.1],
        ],
        140,
        wallAO(hz),
      ),
      metal("#c9bfbb", 0.22, { ao: uAO }),
    ),
  );
  hub.add(many(cbox(0.1, 0.07, 1.1, 0.015), mDark, 72, (o, k) => polar(o, 1.74, (k / 72) * Math.PI * 2, hz - 0.75)));
  hub.add(
    mesh(
      lathe(
        [
          [0, hz - 0.12],
          [1.1, hz - 0.12],
          [1.1, hz - 0.06],
          [0.5, hz - 0.0],
          [0, hz + 0.02],
        ],
        100,
      ),
      new THREE.MeshPhysicalMaterial({ color: "#0c0911", metalness: 0.2, roughness: 0.05, envMap: envOut, clearcoat: 1, vertexColors: true }),
    ),
  );
  const hbar = mesh(new THREE.BoxGeometry(1.75, 0.15, 0.06), hubMat, false);
  hbar.position.set(0.875, 0, hz + 0.06);
  hub.add(hbar);
  const hdot = mesh(new THREE.CylinderGeometry(0.2, 0.2, 0.08, 32).rotateX(Math.PI / 2), hubMat, false);
  hdot.position.z = hz + 0.06;
  hub.add(hdot);
  // one light per check the judge weighed; three never ran and stay dark
  const dial = new THREE.Group();
  leaf.add(dial);
  const RAN = story.checksRan,
    LIT = RAN.map((on, k) => {
      const n = RAN.length,
        a = Math.PI / 2 - (k / n) * Math.PI * 2,
        m = glow(PEARL, 0.1);
      dial.add(mesh(plate(1.27, 1.57, a - (Math.PI * 2) / n + 0.05, a - 0.05, 0.04, 10), m, false));
      return m;
    });
  // sixth ring, never lit
  const dark6 = new THREE.Group();
  leaf.add(dark6);
  dark6.add(mesh(lathe(ringP(7.6, 8.3, -0.86, -0.6, 0.05), 160), metal("#15121a", 0.5, { ao: uAO })));
  dark6.add(many(cbox(0.4, 0.05, 0.05, 0.01), mDark, 90, (o, k) => polar(o, 7.95, (k / 90) * Math.PI * 2, -0.58)));
  const shaft = mesh(white(new THREE.CylinderGeometry(0.62, 0.62, 1, 48).rotateX(Math.PI / 2)), mSteel);
  leaf.add(shaft);
  const shaftLines = many(new THREE.BoxGeometry(0.05, 0.05, 1), glow(PEARL, 2.2), 6, (o, k) => polar(o, 0.63, (k / 6) * Math.PI * 2, 0), false);
  leaf.add(shaftLines);

  /* causeway and one person, for scale */
  const pier = new THREE.Group();
  scene.add(pier);
  const mStone = new THREE.MeshStandardMaterial({ color: "#3b323e", roughness: 0.6, metalness: 0.2, envMap: envOut });
  {
    const d = mesh(new THREE.BoxGeometry(6, 0.9, 190), mStone);
    d.position.set(0, 0.35, 6 + 95);
    pier.add(d);
    const lip = mesh(new THREE.BoxGeometry(9, 1.5, 5), mStone);
    lip.position.set(0, 0.35, 4);
    pier.add(lip);
    pier.add(many(new THREE.BoxGeometry(7.4, 2.6, 1.2), mStone, 18, (o, i) => o.position.set(0, -0.9, 16 + i * 10.5)));
    for (const x of [-2.8, 2.8]) {
      const l = mesh(new THREE.BoxGeometry(0.07, 0.05, 188), glow(PEARL, 1.8), false);
      l.position.set(x, 0.83, 101);
      pier.add(l);
    }
    const man = new THREE.Group(),
      k = new THREE.MeshStandardMaterial({ color: "#120d17", roughness: 0.9 });
    const add = (g, x, y, z) => {
      const m = mesh(g, k);
      m.position.set(x, y, z);
      man.add(m);
      return m;
    };
    add(new THREE.CapsuleGeometry(0.23, 0.62, 4, 12), 0, 1.12, 0).scale.z = 0.7;
    add(new THREE.SphereGeometry(0.125, 16, 12), 0, 1.72, 0);
    add(new THREE.CapsuleGeometry(0.09, 0.7, 4, 8), -0.11, 0.44, 0.05);
    add(new THREE.CapsuleGeometry(0.09, 0.7, 4, 8), 0.11, 0.44, -0.07);
    man.position.set(-1.2, 0.8, 21);
    pier.add(man);
  }

  /* hills and mist */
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
    m.position.set((rnd() - 0.5) * 120, 4.6, [8, -22, -60, -110, -170, -230, -300][i]);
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
    `void main(){vec3 v=w-cameraPosition;float D=length(v);vec3 d=v/D;
  float n1=fbm(w.xz*vec2(.16,.5)+uT*vec2(.03,.05)),n2=vn(w.xz*vec2(.9,2.6)-uT*vec2(.1,.16));
  float amp=.012+.05/(1.+D*.02);vec2 q=u.xy/u.w;q.x+=(n1-.5)*amp*.7;q.y+=(n1-.5)*amp*1.5+(n2-.5)*amp*.35;
  vec3 c=vec3(0.);float bl=.0045;for(int i=-2;i<=2;i++)c+=texture2D(tDiffuse,q+vec2(0.,float(i)*bl)).rgb;c*=.2;
  float f=.12+.88*pow(1.-clamp(-d.y,0.,1.),3.2);
  c=mix(mix(vec3(.018,.012,.035),vec3(.03,.11,.16),uDawn),c*.86,f);
  vec3 hz=sky(normalize(vec3(d.x,.004,d.z)));c=mix(c,hz,1.-exp(-pow(D*.0012,2.)));
  gl_FragColor=vec4(c,1.);}`,
    1024,
  );

  /* ================= INSIDE ================= */
  const inside = new THREE.Group();
  inside.position.y = CY;
  scene.add(inside);
  const FL = -5.2,
    NA = results.length,
    SP = 6,
    Z0 = -8,
    OFF = results.flatMap((abstained, i) => (abstained ? [i] : []));
  const iWall = metal("#4d454c", 0.4, { env: envIn, aniso: 0 }),
    iArch = metal("#6a6d7c", 0.3, { env: envIn, aniso: 0.3 });
  const under = mesh(
    lathe(
      [
        [9.75, -3],
        [9.7, -3],
        [9.7, -106],
        [9.75, -106],
      ],
      96,
    ),
    new THREE.MeshStandardMaterial({ color: "#0c090d", roughness: 1, side: THREE.DoubleSide }),
    false,
  );
  inside.add(under);
  inside.add(
    many(
      lathe(ringP(8.62, 9.8, -0.55, 0.55, 0.14), 120),
      iArch,
      NA,
      (o, i) => {
        o.position.z = Z0 - i * SP;
      },
      false,
    ),
  );
  const arches = new THREE.InstancedMesh(
    lathe(ringP(8.54, 8.64, -0.05, 0.05, 0.01), 140),
    new THREE.MeshBasicMaterial({ color: "#fff", fog: false }),
    NA,
  );
  arches.frustumCulled = false;
  for (let i = 0; i < NA; i++) {
    O.position.set(0, 0, Z0 - i * SP);
    O.rotation.set(0, 0, 0);
    O.scale.set(1, 1, 1);
    O.updateMatrix();
    arches.setMatrixAt(i, O.matrix);
    arches.setColorAt(i, C("#000"));
  }
  inside.add(arches);
  // deposit boxes
  const cells = [],
    NAz = 26;
  for (let k = -1; k < NA; k++)
    for (let j = 0; j < 3; j++)
      for (let a = 0; a < NAz; a++) {
        const t = ((a + 0.5) / NAz) * Math.PI * 2;
        if (Math.sin(t) * 9.2 < FL + 0.7) continue;
        const z = Z0 - k * SP - SP / 2 + (1 - j) * 1.56;
        if (z > -3.6 || z < -105) continue;
        cells.push({ t, z, a, k, j, out: 0 });
      }
  const cg = cbox(2.1, 1.46, 2.6, 0.05),
    gA = new THREE.InstancedBufferAttribute(new Float32Array(cells.length * 3), 3);
  cg.setAttribute("aG", gA);
  function cellGlow(s) {
    s.vertexShader =
      "attribute vec3 aG;varying vec3 vG;varying vec3 vL;\n" +
      s.vertexShader.replace("#include <begin_vertex>", "#include <begin_vertex>\nvG=aG;vL=position;");
    s.fragmentShader =
      "varying vec3 vG;varying vec3 vL;\n" +
      s.fragmentShader.replace(
        "#include <emissivemap_fragment>",
        `
  float ff=step(1.29,vL.z);vec2 e=abs(vL.xy);
  float line=ff*step(e.x,.62)*smoothstep(.035,.02,abs(vL.y+.38));
  float bd=ff*(smoothstep(.10,.0,1.0-e.x)+smoothstep(.10,.0,.68-e.y));
  float seat=ff*smoothstep(.03,.0,abs(max(e.x-.72,e.y-.42)));
  diffuseColor.rgb*=1.-.55*seat;
  totalEmissiveRadiance+=vG*(line*1.5+bd*.22+ff*.05)+vec3(1.,.72,.5)*line*.05;`,
      );
  }
  const mCell = metal("#474a5a", 0.3, { env: envIn, aniso: 0, extra: cellGlow });
  const box = new THREE.InstancedMesh(cg, mCell, cells.length);
  box.frustumCulled = false;
  box.receiveShadow = box.castShadow = false;
  inside.add(box);
  const zAx = V(0, 0, 1),
    mB = new THREE.Matrix4();
  function setCell(i) {
    const c = cells[i],
      r = 10.42 - c.out,
      x = Math.cos(c.t),
      y = Math.sin(c.t);
    mB.makeBasis(V(-y, x, 0).negate().multiplyScalar(1), zAx.clone(), V(-x, -y, 0)); // face looks at the axis
    if (mB.determinant() < 0) mB.makeBasis(V(-y, x, 0), zAx.clone(), V(-x, -y, 0));
    mB.setPosition(x * r, y * r, c.z);
    box.setMatrixAt(i, mB);
  }
  cells.forEach((c, i) => setCell(i));
  const cellAt = (k, j, a) => cells.findIndex((c) => c.k === k && c.j === j && c.a === a);
  // the family tree on the right wall
  const PAR = story.parents; // parent of each of the 25 versions, from Echelon's lineage
  const DEP = PAR.map(() => 0);
  PAR.forEach((p, i) => {
    if (p >= 0) DEP[i] = DEP[p] + 1;
  });
  const ROWS = [24, 25, 0, 1, 2, 3, 4, 5, 6],
    used = new Set(),
    ord = [];
  (function walk(i) {
    const ch = PAR.map((p, k) => (p === i ? k : -1)).filter((k) => k >= 0);
    ch.forEach(walk);
    ord[i] = ch.length ? ch.reduce((a, c) => a + ord[c], 0) / ch.length : (walk.n = (walk.n ?? -1) + 1);
  })(0);
  const LEAF = Math.max(...ord) + 1;
  const NODE = PAR.map((p, i) => {
    let c = i ? 3 + DEP[i] * 2 + (Math.round(ord[i]) % 2) : 2,
      q = Math.round((ord[i] / (LEAF - 1)) * (ROWS.length - 1));
    if (!i) q = 3;
    for (let g = 0; g < 40; g++) {
      const y = (q + [0, 1, -1, 2, -2][g % 5] + 9) % 9,
        x = c + Math.floor(g / 5),
        id = x * 10 + y,
        I = cellAt(Math.floor(x / 3), x % 3, ROWS[y]);
      if (!used.has(id) && I >= 0) {
        used.add(id);
        return { i: I, p };
      }
    }
  });
  // a lettered front for a drawer, readable from the middle of the hall
  function front(i, w, h, m) {
    const g = new THREE.Group(),
      c = cells[i],
      x = Math.cos(c.t),
      y = Math.sin(c.t),
      sg = x > 0 ? 1 : -1;
    const p = new THREE.Mesh(new THREE.PlaneGeometry(w, h), m);
    g.add(p);
    g.userData.set = (out) => {
      const rr = 10.42 - 1.36 - out;
      mB.makeBasis(V(0, 0, sg), V(-y * sg, x * sg, 0), V(-x, -y, 0));
      g.position.set(x * rr, y * rr, c.z);
      g.quaternion.setFromRotationMatrix(mB);
    };
    g.userData.set(0);
    inside.add(g);
    return g;
  }
  const PT = (c) => V(Math.cos(c.t) * 8.2, Math.sin(c.t) * 8.2, c.z);
  const threads = NODE.map((n) => {
    if (n.p < 0) return null;
    const a = cells[NODE[n.p].i],
      b = cells[n.i],
      pts = [];
    for (let q = 0; q <= 24; q++) {
      const t = q / 24,
        e = t * t * (3 - 2 * t);
      let dA = b.t - a.t;
      if (dA > Math.PI) dA -= 2 * Math.PI;
      if (dA < -Math.PI) dA += 2 * Math.PI;
      pts.push(PT({ t: a.t + dA * e, z: mix(a.z, b.z, t) }));
    }
    const m = mesh(
      new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 28, 0.03, 5),
      new THREE.MeshBasicMaterial({ color: hdr(PEARL, 2), fog: false }),
      false,
    );
    inside.add(m);
    m.userData.n = m.geometry.index.count;
    return m;
  });
  const reposts = new Set();
  while (reposts.size < 26) {
    const i = Math.floor(rnd() * cells.length),
      c = cells[i];
    if (c.k < 5 && Math.cos(c.t) > 0.25 && !NODE.some((n) => n.i === i)) reposts.add(i);
  }
  // drawers that slide out on the left wall
  const FL9 = [];
  for (const a of [11, 12, 13]) for (const j of [0, 1, 2]) FL9.push(cellAt(0, j, a));
  for (const a of [11, 12, 13]) FL9.push(cellAt(1, 0, a));
  // Twelve posts, one story. Stand-ins drawn in code, in the hall's own dusk colours: plum, rose, copper, apricot, cream.
  const DU = { bg: "#1d1022", card: "#33192f", line: "#6d3b52", rose: "#e0708a", cop: "#e8845c", apr: "#ffb688", cream: "#ffe9d6", dim: "#b98f98" };
  const postTex = (draw, W = 512, H = 738) => {
    const c = document.createElement("canvas");
    c.width = W;
    c.height = H;
    const x = c.getContext("2d"),
      tx = new THREE.CanvasTexture(c);
    tx.colorSpace = THREE.SRGBColorSpace;
    tx.anisotropy = 8;
    const F = (w, s) => `${w} ${s}px ${FACE},${HINDI},Arial`;
    const h = {
      x,
      rr: (a, b, w, q, r, f, s) => {
        x.beginPath();
        x.roundRect(a, b, w, q, r);
        if (f) {
          x.fillStyle = f;
          x.fill();
        }
        if (s) {
          x.strokeStyle = s;
          x.lineWidth = 3;
          x.stroke();
        }
      },
      tx: (s, a, b, z, f, w = 600, al = "left", m = 480) => {
        x.font = F(w, z);
        x.fillStyle = f;
        x.textAlign = al;
        x.textBaseline = "middle";
        x.fillText(s, a, b, m);
      },
      head: (ls, a, b, w, q, f = DU.apr, al = "left") => {
        let z = 200;
        x.font = F(800, z);
        z = Math.min((z * w) / Math.max(...ls.map((l) => x.measureText(l).width)), q / ls.length / 1.04);
        x.font = F(800, z);
        x.fillStyle = f;
        x.textAlign = al;
        x.textBaseline = "middle";
        ls.forEach((l, k) => x.fillText(l, al === "center" ? a + w / 2 : a, b + q / 2 + (k - (ls.length - 1) / 2) * z * 1.04));
      },
      who: (n, b = 62, f = DU.rose, sub = "now") => {
        x.fillStyle = f;
        x.beginPath();
        x.arc(66, b, 32, 0, 7);
        x.fill();
        x.fillStyle = DU.bg;
        x.beginPath();
        x.arc(66, b - 8, 11, 0, 7);
        x.arc(66, b + 22, 19, Math.PI, 0);
        x.fill();
        h.tx(n, 114, b - 11, 27, DU.cream, 700, "left", 330);
        h.tx(sub, 114, b + 20, 21, DU.dim, 500);
      },
      ico: (k, a, b, s = 17, f = DU.dim) => {
        x.strokeStyle = x.fillStyle = f;
        x.lineWidth = 4;
        x.lineJoin = x.lineCap = "round";
        x.beginPath();
        if (k === "heart") {
          x.moveTo(a, b + s);
          x.bezierCurveTo(a - s * 2, b - s * 0.2, a - s * 0.9, b - s * 1.4, a, b - s * 0.4);
          x.bezierCurveTo(a + s * 0.9, b - s * 1.4, a + s * 2, b - s * 0.2, a, b + s);
          x.fill();
        } else if (k === "talk") {
          x.roundRect(a - s, b - s * 0.9, s * 2, s * 1.5, s * 0.6);
          x.moveTo(a - s * 0.3, b + s * 0.6);
          x.lineTo(a - s * 0.5, b + s * 1.1);
          x.stroke();
        } else if (k === "loop") {
          x.moveTo(a - s, b);
          x.lineTo(a - s, b - s * 0.6);
          x.lineTo(a + s * 0.7, b - s * 0.6);
          x.moveTo(a + s * 0.2, b - s * 1.1);
          x.lineTo(a + s * 0.8, b - s * 0.6);
          x.lineTo(a + s * 0.2, b - s * 0.1);
          x.moveTo(a + s, b);
          x.lineTo(a + s, b + s * 0.6);
          x.lineTo(a - s * 0.7, b + s * 0.6);
          x.stroke();
        } else {
          x.moveTo(a - s, b + s * 0.7);
          x.quadraticCurveTo(a - s * 0.6, b - s * 0.4, a + s * 0.5, b - s * 0.4);
          x.moveTo(a, b - s);
          x.lineTo(a + s, b - s * 0.4);
          x.lineTo(a, b + s * 0.3);
          x.stroke();
        }
      },
      bar: (b, ns) =>
        ns.forEach(([k, n], q) => {
          const a = 58 + q * 142;
          h.ico(k, a, b, 17, k === "heart" ? DU.rose : DU.dim);
          h.tx(n, a + 30, b + 1, 23, DU.dim, 600);
        }),
      dusk: (a, b, w, q, A = "#3a1a3a", B = "#b4505c") => {
        const g = x.createLinearGradient(0, b, 0, b + q);
        g.addColorStop(0, A);
        g.addColorStop(1, B);
        x.fillStyle = g;
        x.fillRect(a, b, w, q);
      },
      city: (a, b, w, q) => {
        x.save();
        x.beginPath();
        x.rect(a, b, w, q);
        x.clip();
        h.dusk(a, b, w, q);
        let v = a,
          k = 2;
        while (v < a + w) {
          k = (k * 7 + 5) % 23;
          const bw = 34 + k,
            bh = q * (0.16 + k / 110);
          x.fillStyle = "#1b0d1f";
          x.fillRect(v, b + q - bh, bw, bh);
          x.fillStyle = DU.cop;
          if (k % 3 === 0) x.fillRect(v + 10, b + q - bh + 18, 8, 11);
          if (k % 4 === 1) x.fillRect(v + bw - 20, b + q - bh + 46, 8, 11);
          v += bw + 3;
        }
        x.restore();
      },
    };
    const go = () => {
      x.fillStyle = DU.bg;
      x.fillRect(0, 0, W, H);
      draw(h, x);
      tx.needsUpdate = true;
      renderer.initTexture(tx);
    };
    go();
    tx.userData.go = go;
    Promise.all([document.fonts.load(`800 40px ${FACE}`, "A"), document.fonts.load(`600 40px ${HINDI}`, "ओ")])
      .then(() => !dead && go())
      .catch(() => {});
    return tx;
  };
  const POSTS = [
    (h) => {
      h.who("@velmora_alerts");
      h.head(["72-HOUR", "POWER", "CUT"], 34, 130, 444, 400);
      h.tx("From tonight. Confirmed.", 36, 580, 30, DU.cream);
      h.bar(672, [
        ["talk", "412"],
        ["loop", "9.1K"],
        ["heart", "6K"],
      ]);
    },
    (h, x) => {
      h.who("city.leaks", 58);
      h.dusk(0, 112, 512, 500, "#4a2138", "#1f0f22");
      x.save();
      x.translate(256, 370);
      x.rotate(-0.1);
      x.fillStyle = "#d9a597";
      x.fillRect(-165, -205, 330, 410);
      x.fillStyle = "#8d5a62";
      for (let k = 0; k < 11; k++) x.fillRect(-130, -165 + k * 32, k % 4 === 3 ? 150 : 260, 9);
      x.restore();
      h.rr(24, 392, 464, 190, 14, "rgba(29,16,34,.9)");
      h.head(["LEAKED", "MEMO"], 48, 402, 416, 170);
      h.ico("heart", 52, 672, 20, DU.rose);
      h.ico("talk", 116, 672, 20);
      h.ico("share", 180, 672, 20);
      h.tx("3,204 likes", 476, 672, 24, DU.dim, 600, "right");
    },
    (h) => {
      h.dusk(0, 0, 512, 738, "#251430", "#3b1d33");
      h.rr(28, 96, 440, 520, 34, DU.card);
      h.ico("share", 70, 144, 15);
      h.tx("फ़ॉरवर्ड किया गया", 96, 145, 25, DU.dim, 600);
      h.head(["72 घंटे", "बिजली", "बंद"], 56, 180, 380, 350);
      h.tx("11:42", 440, 582, 23, DU.dim, 500, "right");
      h.rr(28, 652, 440, 58, 29, "#2c1629");
    },
    (h, x) => {
      h.dusk(0, 0, 512, 738, "#2a1530", "#8a3d4c");
      h.rr(150, 250, 190, 350, 28, "#150a18", DU.cop);
      h.rr(176, 480, 138, 94, 12, DU.cop);
      x.fillStyle = DU.apr;
      x.beginPath();
      x.moveTo(262, 310);
      x.lineTo(212, 400);
      x.lineTo(243, 400);
      x.lineTo(226, 462);
      x.lineTo(282, 368);
      x.lineTo(249, 368);
      x.fill();
      h.head(["CHARGE", "NOW"], 34, 40, 444, 190, DU.cream);
      ["heart", "talk", "share"].forEach((k, q) => h.ico(k, 456, 380 + q * 86, 24, q ? DU.cream : DU.rose));
      h.tx("Before midnight", 34, 660, 29, DU.cream);
      x.fillStyle = DU.line;
      x.fillRect(0, 724, 512, 8);
      x.fillStyle = DU.apr;
      x.fillRect(0, 724, 310, 8);
    },
    (h) => {
      h.who("Velmora Neighbours", 62, DU.cop, "2 min");
      h.dusk(0, 118, 512, 440, "#c9586a", "#e58a5e");
      h.head(["72-HOUR", "BLACKOUT", "TONIGHT"], 34, 140, 444, 396, "#2a1022", "center");
      h.ico("heart", 56, 604, 16, DU.rose);
      h.tx("2.4K", 84, 605, 23, DU.dim);
      h.tx("816 comments", 476, 605, 23, DU.dim, 500, "right");
      h.bar(684, [
        ["heart", ""],
        ["talk", ""],
        ["share", ""],
      ]);
    },
    (h) => {
      h.who("@told_you_so", 62, DU.apr);
      h.tx("Told you all.", 36, 140, 33, DU.cream);
      h.rr(32, 184, 448, 408, 26, DU.card, DU.line);
      h.tx("@northside_now", 60, 226, 25, DU.dim, 600);
      h.head(["3-DAY", "SHUT-", "DOWN"], 60, 256, 392, 316);
      h.bar(672, [
        ["talk", "88"],
        ["loop", "1.7K"],
        ["heart", "2K"],
      ]);
    },
    (h) => {
      h.city(0, 0, 512, 738);
      [0, 1, 2].forEach((k) => h.rr(24 + k * 158, 24, 148, 6, 3, k < 2 ? DU.cream : DU.line));
      h.who("velmora.live", 82, DU.cop);
      h.head(["आज रात", "बिजली", "बंद"], 40, 170, 432, 360, DU.cream, "center");
      h.rr(28, 656, 456, 54, 27, null, DU.cream);
    },
    (h) => {
      h.dusk(0, 0, 512, 738, "#251430", "#3b1d33");
      h.rr(28, 40, 270, 84, 26, DU.card);
      h.tx("Is this real?", 56, 83, 30, DU.cream);
      h.rr(150, 148, 334, 84, 26, "#5a2840");
      h.tx("Everyone says so", 178, 191, 30, DU.cream, 600, "left", 285);
      h.rr(28, 258, 440, 400, 34, DU.card);
      h.ico("share", 70, 302, 15);
      h.head(["FORWARD", "FAST"], 56, 326, 384, 270);
      h.tx("11:58", 440, 626, 23, DU.dim, 500, "right");
    },
    (h, x) => {
      h.who("Orrin Market Buzz", 62, DU.rose, "5 min");
      h.dusk(0, 118, 512, 330, "#5b2940", "#a34d56");
      for (let k = 0; k < 3; k++) {
        x.fillStyle = "#1b0d1f";
        x.fillRect(24, 206 + k * 96, 464, 12);
      }
      h.rr(68, 166, 54, 40, 4, DU.cop);
      h.rr(372, 262, 60, 40, 4, DU.cop);
      h.head(["BUY AN", "INVERTER"], 34, 462, 444, 160);
      h.tx("Already sold out", 36, 690, 28, DU.cream, 600);
      h.ico("heart", 420, 690, 18, DU.rose);
      h.ico("talk", 468, 690, 18);
    },
    (h, x) => {
      h.who("grid.watch", 58, DU.apr);
      h.dusk(0, 112, 490, 480, "#3a1a3a", "#d9705c");
      x.strokeStyle = "#1b0d1f";
      x.lineWidth = 9;
      x.beginPath();
      for (const [a, b, c, d] of [
        [245, 150, 170, 592],
        [245, 150, 320, 592],
        [130, 250, 360, 250],
        [150, 340, 340, 340],
        [222, 280, 300, 470],
        [268, 280, 190, 470],
      ]) {
        x.moveTo(a, b);
        x.lineTo(c, d);
      }
      x.stroke();
      h.head(["THEY’RE", "HIDING IT"], 28, 390, 436, 180, DU.cream);
      x.fillStyle = "#5a2840";
      x.fillRect(498, 112, 14, 480);
      [0, 1, 2, 3].forEach((k) => {
        x.fillStyle = k ? DU.line : DU.apr;
        x.beginPath();
        x.arc(214 + k * 28, 632, 7, 0, 7);
        x.fill();
      });
      h.bar(690, [
        ["heart", ""],
        ["talk", ""],
        ["share", ""],
      ]);
    },
    (h) => {
      h.head(["इन्वर्टर", "खरीद लें"], 34, 50, 444, 330);
      h.tx("72 घंटे बिजली नहीं", 36, 424, 34, DU.cream);
      h.rr(34, 476, 444, 3, 1, DU.line);
      h.tx("14.8K", 36, 528, 42, DU.apr, 800);
      h.tx("reposts", 176, 532, 26, DU.dim);
      h.who("@velmora_khabar", 650, DU.rose);
    },
    (h) => {
      h.city(0, 0, 512, 738);
      h.rr(28, 30, 96, 46, 10, DU.rose);
      h.tx("LIVE", 76, 54, 27, "#2a1022", 800, "center");
      h.tx("8.2K", 142, 54, 26, DU.cream);
      h.head(["CITY", "GOES", "DARK"], 34, 110, 444, 370, DU.cream);
      [
        [452, 560, 22],
        [418, 490, 15],
        [470, 440, 12],
      ].forEach(([a, b, s]) => h.ico("heart", a, b, s, DU.rose));
    },
  ];
  // The posts said the power would go. One check, and theirs does; what is left lit is a single word across the whole wall.
  const PTX = POSTS.map((p) => postTex(p));
  const c4 = cells[FL9[4]],
    PZW = Math.abs(cells[FL9[1]].z - cells[FL9[0]].z),
    PTH = Math.abs(cells[FL9[3]].t - cells[FL9[0]].t) * 8.75,
    BW = PZW * 2 + 1.36,
    BH = PTH * 2 + 1.96;
  const slice = (q, w) => {
    const c = document.createElement("canvas");
    c.width = 512;
    c.height = 738;
    const x = c.getContext("2d"),
      tx = new THREE.CanvasTexture(c);
    tx.colorSpace = THREE.SRGBColorSpace;
    tx.anisotropy = 8;
    const u = 512 / 1.36,
      X = -(q * PZW) * u,
      Y = -(w * PTH) * u,
      WW = BW * u,
      HH = BH * u;
    const go = () => {
      x.setTransform(1, 0, 0, 1, 0, 0);
      x.fillStyle = "#000";
      x.fillRect(0, 0, 512, 738);
      x.font = `800 400px ${FACE},Arial`;
      x.textAlign = "left";
      x.textBaseline = "alphabetic";
      const m = x.measureText("FALSE"),
        mw = m.actualBoundingBoxRight + m.actualBoundingBoxLeft,
        mh = m.actualBoundingBoxAscent;
      const an = -0.6,
        L = WW * 1.0,
        k = L / mw,
        hh = mh * k * 1.12,
        pd = 0.055 * WW;
      x.translate(X + WW / 2, Y + HH / 2);
      x.rotate(an);
      x.strokeStyle = x.fillStyle = "#ffe0c6";
      x.lineWidth = 0.028 * WW;
      x.strokeRect(-L / 2 - pd, -hh / 2 - pd, L + 2 * pd, hh + 2 * pd);
      x.scale(k, k * 1.12);
      x.fillText("FALSE", -mw / 2 + m.actualBoundingBoxLeft, mh / 2);
      tx.needsUpdate = true;
    };
    go();
    document.fonts
      .load(`800 40px ${FACE}`, "A")
      .then(() => !dead && go())
      .catch(() => {});
    return tx;
  };
  const flips = FL9.map((i, k) => {
    const g = front(i, 1.36, 1.96, lit(PTX[k])),
      pl = g.children[0];
    pl.position.z = 0.025;
    const rim2 = mesh(cbox(1.42, 2.02, 0.04, 0.01), mDark, false);
    g.add(rim2);
    const bk =
      k < 9
        ? new THREE.Mesh(
            pl.geometry,
            new THREE.MeshBasicMaterial({
              map: slice(k % 3, Math.floor(k / 3)),
              blending: THREE.AdditiveBlending,
              transparent: true,
              depthWrite: false,
              fog: false,
              color: "#000",
            }),
          )
        : null;
    if (bk) {
      bk.position.z = 0.03;
      g.add(bk);
    }
    const c = cells[i];
    return { g, pl, bk, i, d: k === 4 ? 0 : 0.12 + Math.hypot((c.t - c4.t) * 8, c.z - c4.z) / 9 };
  });
  const cutK = [1, 0.12, 0.85, 0.06, 0.5, 0.03, 0.03],
    cut = (q) => {
      const v = q * (cutK.length - 1),
        n = Math.min(cutK.length - 2, Math.floor(v));
      return mix(cutK[n], cutK[n + 1], sm(0.3, 0.7, v - n));
    };
  // Where it started: every copy on the tree is a post; the first one counts back from 78 to 1, then shows itself
  const nodeF = NODE.map((n, k) => (k ? front(n.i, 1.36, 1.96, lit(PTX[(k * 5) % 12])) : null));
  const NP = story.posts;
  let rootN = NP;
  const rootT = postTex((h) => {
    if (rootN > 1) {
      h.dusk(0, 0, 512, 738, "#2a1530", "#7a3548");
      h.tx("POST", 256, 120, 44, DU.cream, 700, "center");
      h.head([String(rootN)], 40, 170, 432, 380, DU.apr, "center");
      h.tx(`OF ${NP}`, 256, 620, 44, DU.cream, 700, "center");
      return;
    }
    h.rr(0, 0, 512, 92, 0, DU.apr);
    h.tx("THE FIRST POST", 256, 48, 40, "#2a1022", 800, "center", 450);
    h.who(story.firstPost.handle, 160, DU.rose, `${story.firstPost.accountDays} days old`);
    h.head(["72-HOUR", "POWER", "CUT"], 34, 214, 444, 350);
    h.rr(34, 590, 444, 3, 1, DU.line);
    h.tx(String(story.firstPost.shares), 40, 662, 64, DU.cream, 800);
    h.tx("shares yet", 96, 666, 32, DU.dim);
  });
  rootT.generateMipmaps = false;
  rootT.minFilter = THREE.LinearFilter;
  const rootF = front(NODE[0].i, 1.36, 1.96, lit(rootT));
  const repF = (() => {
    const by = PTX.map(() => []);
    [...reposts].forEach((i, k) => {
      const g = front(i, 1.36, 1.96, null);
      g.userData.set(0.03);
      g.updateMatrix();
      by[k % 12].push(g.matrix.clone());
      inside.remove(g);
    });
    return by.map((ms, k) => {
      const m = new THREE.InstancedMesh(new THREE.PlaneGeometry(1.36, 1.96), lit(PTX[k]), Math.max(1, ms.length));
      ms.forEach((q, a) => m.setMatrixAt(a, q));
      m.count = ms.length;
      m.frustumCulled = false;
      inside.add(m);
      return m;
    });
  })();
  // Where it runs: the nine drawers are one browser window, with the whole job on its page
  const WH = Math.round((1536 * BH) / BW),
    winT = postTex(
      (h, x) => {
        const W = 1536,
          H = WH,
          U = W / BW,
          tw = 1.36 * U,
          th = 1.96 * U,
          cx = (q) => q * PZW * U,
          cy = (w) => w * PTH * U,
          p = 26,
          top = th * 0.34; // tile corners, so nothing is cut by a gap
        h.dusk(0, 0, W, H, "#2b1530", "#4a2138");
        x.fillStyle = "#190d1d";
        x.fillRect(0, 0, W, top);
        [DU.rose, DU.cop, DU.apr].forEach((c, k) => {
          x.fillStyle = c;
          x.beginPath();
          x.arc(64 + k * 56, 56, 18, 0, 7);
          x.fill();
        });
        h.rr(cx(1) + p, 18, tw - 2 * p, top * 0.42, 24, "#3a1b35");
        h.tx("Echelon", cx(1) + tw / 2, 18 + top * 0.21, 48, DU.cream, 700, "center");
        h.rr(p, top * 0.52, W - 2 * p, top * 0.38, 44, "#3a1b35", DU.line);
        const ly = top * 0.71;
        h.rr(66, ly - 8, 38, 30, 5, DU.apr);
        x.strokeStyle = DU.apr;
        x.lineWidth = 6;
        x.beginPath();
        x.arc(85, ly - 8, 13, Math.PI, 0);
        x.stroke();
        h.tx("your browser", 128, ly, 48, DU.cream, 600, "left", tw - 150);
        // the feed, read
        const card = (k, q, w, y0, sy, sh) => {
          const y = cy(w) + y0,
            ww = tw - 2 * p,
            hh = th - y0 - p;
          x.save();
          x.beginPath();
          x.roundRect(cx(q) + p, y, ww, hh, 22);
          x.clip();
          x.fillStyle = "#23121f";
          x.fillRect(cx(q) + p, y, ww, hh);
          const z = Math.min(ww / 512, hh / sh);
          x.drawImage(PTX[k].image, 0, sy, 512, sh, cx(q) + p + (ww - 512 * z) / 2, y + (hh - sh * z) / 2, 512 * z, sh * z);
          x.restore();
          h.rr(cx(q) + p, y, ww, hh, 22, null, DU.line);
        };
        card(0, 0, 0, top + p, 112, 420);
        card(4, 0, 1, p, 0, 738);
        card(8, 0, 2, p, 0, 738);
        // the family tree, traced
        const X = (q) => cx(1) + tw * 0.12 + q * tw * 0.76,
          N = [
            [0.5, 0.0],
            [0, 0.5],
            [0.5, 0.5],
            [1, 0.5],
            [0, 1.12],
            [0.34, 1.12],
            [0.67, 1.12],
            [1, 1.12],
            [0, 1.62],
            [0.34, 1.62],
            [0.67, 1.62],
            [1, 1.62],
          ].map(([a, b]) => [X(a), b < 1 ? top + 70 + b * (th - top - 70) * 1.35 : cy(1) + (b - 1) * th * 1.3]),
          Pa = [-1, 0, 0, 0, 1, 1, 2, 3, 4, 5, 6, 7];
        x.lineWidth = 9;
        x.strokeStyle = DU.cop;
        N.forEach(([a, b], k) => {
          if (Pa[k] < 0) return;
          const [c, d] = N[Pa[k]];
          x.beginPath();
          x.moveTo(c, d);
          x.bezierCurveTo(c, (b + d) / 2, a, (b + d) / 2, a, b);
          x.stroke();
        });
        N.forEach(([a, b], k) => {
          x.fillStyle = k ? DU.rose : DU.apr;
          x.beginPath();
          x.arc(a, b, k ? 24 : 46, 0, 7);
          x.fill();
        });
        // five agents, each done
        const tick = (w, y, hh, l) => {
          const a = cx(2) + p,
            b = cy(w) + y;
          h.rr(a, b, tw - 2 * p, hh, 20, "#23121f", DU.line);
          x.strokeStyle = DU.apr;
          x.lineWidth = 11;
          x.lineCap = x.lineJoin = "round";
          x.beginPath();
          x.moveTo(a + 34, b + hh * 0.52);
          x.lineTo(a + 56, b + hh * 0.7);
          x.lineTo(a + 92, b + hh * 0.32);
          x.stroke();
          h.rr(a + 126, b + hh * 0.4, (tw - 2 * p - 160) * l, hh * 0.2, 9, DU.dim);
        };
        const h1 = (th - top - 3 * p) / 2,
          h2 = (th - 4 * p) / 3;
        tick(0, top + p, h1, 0.9);
        tick(0, top + 2 * p + h1, h1, 0.6);
        tick(1, p, h2, 1);
        tick(1, 2 * p + h2, h2, 0.7);
        tick(1, 3 * p + 2 * h2, h2, 0.85);
        // the answer, and how sure
        for (const q of [1, 2]) h.rr(cx(q) + p, cy(2) + p, tw - 2 * p, th - 2 * p - 14, 30, DU.apr);
        h.head(["FALSE"], cx(1) + p + 24, cy(2) + p, tw - 2 * p - 48, th - 2 * p - 14, "#2a1022", "center");
        const gx = cx(2) + tw / 2,
          gy = cy(2) + th * 0.52,
          rr = tw * 0.3;
        x.lineCap = "butt";
        x.lineWidth = 32;
        x.strokeStyle = "rgba(42,16,34,.25)";
        x.beginPath();
        x.arc(gx, gy, rr, Math.PI, 0);
        x.stroke();
        x.strokeStyle = "#2a1022";
        x.beginPath();
        x.arc(gx, gy, rr, Math.PI, -0.1);
        x.stroke();
        x.lineWidth = 14;
        x.lineCap = "round";
        x.beginPath();
        x.moveTo(gx, gy);
        x.lineTo(gx + rr * 0.74, gy - 16);
        x.stroke();
        h.tx(sure, gx, cy(2) + th * 0.73, 66, "#2a1022", 800, "center", tw - 2 * p - 50);
      },
      1536,
      WH,
    );
  const JOB = [
    [11, 0],
    [11, 1],
    [11, 2],
    [12, 0],
    [12, 1],
    [12, 2],
    [13, 0],
    [13, 1],
    [13, 2],
  ].map(([a, j], k) => {
    const i = cellAt(2, j, a),
      g = front(i, 1.36, 1.96, lit(winT)),
      uv = g.children[0].geometry.attributes.uv,
      q = k % 3,
      w = Math.floor(k / 3);
    for (let v = 0; v < uv.count; v++) uv.setXY(v, (q * PZW + uv.getX(v) * 1.36) / BW, 1 - (w * PTH + (1 - uv.getY(v)) * 1.96) / BH);
    return { i, g };
  });
  const sendC = cellAt(3, 0, 12),
    sendF = front(
      sendC,
      1.36,
      1.96,
      lit(
        postTex((h, x) => {
          h.dusk(0, 0, 512, 738, "#2a1530", "#8a3d4c");
          h.rr(116, 96, 280, 340, 22, DU.cream);
          h.dusk(142, 122, 228, 190, "#5b2940", "#e8845c");
          x.fillStyle = "#2a1022";
          x.beginPath();
          x.moveTo(142, 312);
          x.lineTo(216, 214);
          x.lineTo(268, 278);
          x.lineTo(306, 238);
          x.lineTo(370, 312);
          x.fill();
          h.rr(142, 340, 228, 16, 8, DU.dim);
          h.rr(142, 374, 150, 16, 8, DU.dim);
          x.fillStyle = DU.apr;
          x.strokeStyle = "#2a1022";
          x.lineWidth = 14;
          x.beginPath();
          x.arc(396, 436, 66, 0, 7);
          x.fill();
          x.lineCap = x.lineJoin = "round";
          x.beginPath();
          x.moveTo(396, 470);
          x.lineTo(396, 404);
          x.moveTo(368, 430);
          x.lineTo(396, 402);
          x.lineTo(424, 430);
          x.stroke();
          h.head(["YOUR", "UPLOAD"], 50, 520, 412, 180, DU.cream, "center");
        }),
      ),
    );
  const wallPt = (a, z) => {
      const q = (a / 26) * Math.PI * 2;
      return V(Math.cos(q) * 8.86, Math.sin(q) * 8.86, z);
    },
    ZB = Z0 - 15;
  const line = (pts, n) => {
    const m = mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts, false, "catmullrom", 0.02), n, 0.028, 6), glow(PEARL, 2), false);
    inside.add(m);
    return m;
  };
  const WZ = PZW * 1.5 + 0.03,
    run4 = (a, b, c, d) => Array.from({ length: 9 }, (_, k) => [mix(a, c, k / 9), mix(b, d, k / 9)]);
  const loopL = line(
      [...run4(11, WZ, 11, -WZ), ...run4(11, -WZ, 14, -WZ), ...run4(14, -WZ, 14, WZ), ...run4(14, WZ, 11, WZ), [11, WZ]].map(([a, z]) =>
        wallPt(a, ZB + z),
      ),
      240,
    ),
    outL = line(
      [
        [12.5, -WZ],
        [12.5, -2.9],
        [12.5, -3.75],
      ].map(([a, z]) => wallPt(a, ZB + z)),
      30,
    );
  // floor
  const floor = mirror(
    15.6,
    103,
    `void main(){vec2 q=u.xy/u.w;float g=vn(w.xz*vec2(3.,.7));q.y+=(g-.5)*.004;
  vec3 c=vec3(0.);for(int i=-2;i<=2;i++)c+=texture2D(tDiffuse,q+vec2(0.,float(i)*.0028)).rgb;c*=.2;
  vec3 d=normalize(w-cameraPosition);float f=.22+.6*pow(1.-clamp(-d.y,0.,1.),3.);
  float sl=smoothstep(.03,.0,abs(fract(w.z/3.)-.5)*3.-0.)+smoothstep(.03,.0,abs(abs(w.x)-3.2));
  c=c*f*vec3(.95,.9,.92)+vec3(.012,.009,.012);c*=1.-.5*min(sl,1.);gl_FragColor=vec4(c,1.);}`,
    1024,
  );
  floor.position.set(0, CY + FL, -54.5);
  {
    const a = Math.asin(FL / 9.72),
      s = new THREE.Shape();
    s.absarc(0, 0, 9.72, Math.PI - a, 2 * Math.PI + a, false); // threshold under the floor
    const m = mesh(white(new THREE.ExtrudeGeometry(s, { depth: 0.6, bevelEnabled: false, curveSegments: 48 })), mBlock);
    m.position.z = -3.5;
    inside.add(m);
    const l = mesh(new THREE.BoxGeometry(15.6, 0.05, 0.05), glow(PEARL, 1.3), false);
    l.position.set(0, FL - 0.02, -2.88);
    inside.add(l);
  }
  // far-end light and the beam that spills from the doorway
  const farC = hdr("#ffd9b8", 2.1);
  const farMat = new THREE.MeshBasicMaterial({ color: hdr("#ffd9b8", 2.1), transparent: true, fog: false });
  const far = new THREE.Mesh(new THREE.CircleGeometry(9.7, 64), farMat);
  far.position.z = -106.2;
  inside.add(far);
  const beamMat = new THREE.ShaderMaterial({
    uniforms: { ...S, k: { value: 0 } },
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    vertexShader:
      "varying vec3 p;varying vec3 n;varying vec3 v;void main(){p=position;n=normalize(normalMatrix*normal);vec4 m=modelViewMatrix*vec4(position,1.);v=normalize(-m.xyz);gl_Position=projectionMatrix*m;}",
    fragmentShader:
      SKY +
      "varying vec3 p;varying vec3 n;varying vec3 v;uniform float k;void main(){float a=atan(p.y,p.x);float r=fbm(vec2(a*5.,p.z*.03-uT*.03));float f=pow(1.-clamp(p.z/46.,0.,1.),2.)*smoothstep(0.,3.,p.z);gl_FragColor=vec4(vec3(1.,.78,.55)*f*k*smoothstep(.2,.9,r)*pow(abs(dot(n,v)),1.5)*.5,1.);}",
  });
  [9.4, 7, 4.6].forEach((r) => {
    const g = new THREE.CylinderGeometry(r * 1.75, r, 46, 72, 1, true).rotateX(Math.PI / 2);
    g.translate(0, 0, 23);
    const m = new THREE.Mesh(g, beamMat);
    inside.add(m);
    return m;
  });
  const dust = new THREE.Points(
    new THREE.BufferGeometry().setAttribute(
      "position",
      new THREE.Float32BufferAttribute(
        [...Array(420)].flatMap(() => [(rnd() - 0.5) * 13, (rnd() - 0.4) * 11, -4 - rnd() * 98]),
        3,
      ),
    ),
    new THREE.PointsMaterial({ color: hdr("#ffd9b5", 1.1), size: 0.035, transparent: true, opacity: 0.6, depthWrite: false, fog: false }),
  );
  inside.add(dust);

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

  /* ================= THE LIES, AND THE TRUTH: every screen in both cities ================= */
  // tiles of one picture sheet, 4 across and 6 down
  const TW = 512,
    TH2 = 320,
    sheet = document.createElement("canvas");
  sheet.width = 2048;
  sheet.height = 1920;
  const atlas = new THREE.CanvasTexture(sheet);
  atlas.colorSpace = THREE.SRGBColorSpace;
  atlas.anisotropy = 8;
  atlas.flipY = false;
  async function paint() {
    const x = sheet.getContext("2d"),
      F = `${FACE},${HINDI},Arial,sans-serif`;
    await Promise.all([document.fonts.load(`800 40px ${FACE}`, "A").catch(() => {}), document.fonts.load(`500 40px ${HINDI}`, "ओ").catch(() => {})]);
    const tile = (n, f) => {
      x.save();
      x.translate((n % 4) * TW, Math.floor(n / 4) * TH2);
      x.beginPath();
      x.rect(0, 0, TW, TH2);
      x.clip();
      f();
      x.restore();
    };
    const bg = (a, b) => {
      const g = x.createLinearGradient(0, 0, TW, TH2);
      g.addColorStop(0, a);
      g.addColorStop(1, b);
      x.fillStyle = g;
      x.fillRect(0, 0, TW, TH2);
    };
    const t = (s, px, py, sz, c = "#fff", w = 800, al = "left", max = TW - 56) => {
      x.font = `${w} ${sz}px ${F}`;
      while (x.measureText(s).width > max && sz > 14) {
        sz--;
        x.font = `${w} ${sz}px ${F}`;
      }
      x.fillStyle = c;
      x.textAlign = al;
      x.fillText(s, px, py);
    };
    const lie = (n, k, a, b, c = "#5a0d16", d = "#17060c") =>
      tile(n, () => {
        bg(c, d);
        x.fillStyle = "#ff3b46";
        x.fillRect(28, 42, 56, 8);
        t(k, 28, 86, 23, "#ff9aa0", 700);
        t(a, 28, 158, 70);
        t(b, 28, 230, 70);
        t("Forward to everyone  ➜", 28, 292, 20, "#ffc4c6", 500);
      });
    lie(0, "VELMORA · TONIGHT", "72-HOUR", "BLACKOUT");
    lie(1, "NORTHGATE POWER", "LEAKED", "MEMO", "#4c0f3c", "#12050f");
    lie(2, "VELMORA · URGENT", "CHARGE", "EVERYTHING");
    lie(3, "ORRIN MARKET", "INVERTERS", "SOLD OUT", "#4c0f3c", "#12050f");
    lie(4, "POWER CUT CONFIRMED", "FORWARD", "FAST");
    tile(5, () => {
      bg("#8d0f18", "#2b050a");
      t("72 घंटे", 28, 150, 84, "#fff", 500);
      t("बिजली बंद", 28, 248, 72, "#fff", 500);
    });
    tile(6, () => {
      bg("#fffaf2", "#e6eefb");
      t("NORTHGATE POWER", 30, 84, 24, "#31619c", 700);
      t("No shutdown", 30, 168, 66, "#173055");
      t("planned.", 30, 240, 66, "#173055");
    });
    atlas.needsUpdate = true;
  }
  paint();
  const TILE = "vec2 at(float n,vec2 q){q=clamp(q,vec2(.004),vec2(.996));return vec2((mod(n,4.)+q.x)/4.,(floor(n/4.)+1.-q.y)/6.);}\n";
  const HASH = SKY.slice(SKY.indexOf("float h2"), SKY.indexOf("vec3 sky"));
  // a wall of screens; "bad" ones tear and flicker
  function screens(list, bad) {
    const g = new THREE.PlaneGeometry(1, 1);
    g.setAttribute("n", new THREE.InstancedBufferAttribute(new Float32Array(list.map((l) => l[0])), 1));
    const m = new THREE.ShaderMaterial({
      uniforms: { ...S, map: { value: atlas } },
      vertexShader:
        "attribute float n;varying float N;varying vec2 q;varying float r;varying float D;void main(){N=n;q=uv;r=fract(instanceMatrix[3][0]*.137+instanceMatrix[3][2]*.311);vec4 p=viewMatrix*modelMatrix*instanceMatrix*vec4(position,1.);D=-p.z;gl_Position=projectionMatrix*p;}",
      fragmentShader:
        "uniform float uT;uniform sampler2D map;varying float N;varying vec2 q;varying float r;varying float D;" +
        HASH +
        TILE +
        (bad
          ? `void main(){float T=floor(uT*9.+r*40.);float burst=step(.80,h2(vec2(floor(uT*1.6+r*17.),r*31.)));
     vec2 u=q;float band=floor(q.y*18.);u.x+=(h2(vec2(band,T))-.5)*.16*burst*step(.55,h2(vec2(T,band)));
     float s=.006+.02*burst;vec3 c=vec3(texture2D(map,at(N,u+vec2(s,0.))).r,texture2D(map,at(N,u)).g,texture2D(map,at(N,u-vec2(s,0.))).b);
     c=mix(c,vec3(dot(c,vec3(.4,.4,.2)))*vec3(1.35,.42,.42),.42);c*=.86+.14*sin(q.y*420.);c*=.82+.18*h2(vec2(T,r));
     vec2 e=min(q,1.-q);c+=vec3(1.,.07,.06)*smoothstep(.02,.0,min(e.x,e.y))*1.6;
     gl_FragColor=vec4(mix(c*1.45,vec3(.12,.014,.02),1.-exp(-D*.0018)),1.);}`
          : `void main(){vec3 c=texture2D(map,at(N,q)).rgb;vec2 e=min(q,1.-q);c=mix(c,vec3(1.),smoothstep(.022,.016,min(e.x,e.y)));gl_FragColor=vec4(c*1.02,1.);}`),
    });
    const I = new THREE.InstancedMesh(g, m, list.length);
    I.frustumCulled = false;
    list.forEach(([, x, y, z, w, ry], i) => {
      O.position.set(x, y, z);
      O.rotation.set(0, ry || 0, 0);
      O.scale.set(w, w * 0.625, 1);
      O.updateMatrix();
      I.setMatrixAt(i, O.matrix);
    });
    return I;
  }

  /* ---------- the city that crime runs: both sides of the water, in front of the vault ---------- */
  const bad = new THREE.Group();
  scene.add(bad);
  {
    const B = [],
      SC = [],
      near = [];
    const lies = [0, 5, 2, 0, 4, 1, 5, 0, 3, 4];
    let q = 0;
    for (const s of [-1, 1])
      for (let i = 0; i < 8; i++) {
        const z = 58 + i * 17 + (s > 0 ? 5 : 0),
          w = 13 + rnd() * 4,
          h = 30 + rnd() * 42,
          x = s * (25 + w / 2 + rnd() * 5);
        B.push([x, h, z, w, 12]);
        if (rnd() > 0.4) B.push([x + s * 2, h * 1.3, z - 1, w * 0.55, 7]);
        const f = x - s * (w / 2 + 0.12),
          W = 10.6;
        SC.push([lies[q++ % 10], f, 9 + rnd() * (h * 0.35), z, W, (-s * Math.PI) / 2]);
        SC.push([lies[(q + 2) % 10], x, h * 0.58 + 3, z + 6.15, w * 0.92, 0]);
        near.push(V(f - s * 1, h * 0.62, z));
      }
    for (let i = 0; i < 190; i++) {
      const s = rnd() < 0.5 ? -1 : 1,
        x = s * (50 + rnd() * 190),
        z = 20 + rnd() * 190;
      B.push([x, 14 + rnd() * rnd() * 78, z, 9 + rnd() * 9, 9 + rnd() * 8]);
      if (i % 7 === 0) {
        const b = B.at(-1);
        SC.push([lies[i % 10], b[0], b[1] * 0.72, z + b[4] / 2 + 0.15, b[3] * 0.95, 0]);
      }
    }
    // more towers beside and behind the vault, so the skyline closes in
    for (let i = 0; i < 210; i++) {
      const s = rnd() < 0.42 ? -1 : 1,
        z = 30 - rnd() * 330,
        x = s * (34 + Math.max(0, -z) * 0.12 + rnd() * (70 + Math.max(0, -z) * 0.5)),
        h = 16 + rnd() * rnd() * 92,
        w = 9 + rnd() * 10;
      B.push([x, h, z, w, 9 + rnd() * 8]);
      if (z > -90 && i % 7 === 0) SC.push([lies[i % 10], x, h * 0.7, z + 8.7, w * 1.05, 0]);
    }
    // free-standing giants by the water
    SC.push([0, 19.5, 17, 58, 14, -0.3], [5, -20, 23, 48, 15, 0.4], [4, 30, 33, 84, 16, -0.5]);
    const g = new THREE.BoxGeometry(1, 1, 1);
    g.translate(0, 0.5, 0);
    const m = new THREE.ShaderMaterial({
      uniforms: S,
      vertexShader:
        "varying vec3 w;varying vec3 n;varying float r;void main(){vec4 p=modelMatrix*instanceMatrix*vec4(position,1.);w=p.xyz;n=normal;r=fract(instanceMatrix[3][0]*1.73+instanceMatrix[3][2]*.37);gl_Position=projectionMatrix*viewMatrix*p;}",
      fragmentShader:
        SKY +
        `uniform float uOut;varying vec3 w;varying vec3 n;varying float r;void main(){float a=abs(n.x)>.5?w.z:w.x;vec2 g=vec2(a/1.5,w.y/2.4);vec2 id=floor(g),f=fract(g);
   float win=step(.2,f.x)*step(f.x,.8)*step(.3,f.y)*step(f.y,.74)*step(abs(n.y),.5);float on=step(.62,h2(id+r*91.))*step(uOut,h2(id*1.7+r*53.)*.55+clamp((210.-w.z)/420.,0.,.5)),alarm=step(.86,h2(id.yx+r*7.));
   vec3 c=mix(vec3(.010,.007,.014),vec3(.030,.013,.022),r);c+=vec3(.26,.016,.018)*exp(-w.y*.055)*(.5+.5*fbm(vec2(a*.13,w.y*.1)));
   c+=win*on*mix(vec3(1.0,.52,.25),vec3(1.7,.06,.05)*(.6+.4*sin(uT*3.+r*40.)),alarm)*mix(.3,1.,h2(id.yx+r));
   float D=length(w-cameraPosition);c=mix(c,vec3(.105,.012,.017),1.-exp(-D*.0034-max(0.,9.-w.y)*.03));gl_FragColor=vec4(c,1.);}`,
    });
    const I = new THREE.InstancedMesh(g, m, B.length);
    I.frustumCulled = false;
    B.forEach(([x, h, z, w, d], i) => {
      O.position.set(x, -0.5, z);
      O.rotation.set(0, 0, 0);
      O.scale.set(w, h, d);
      O.updateMatrix();
      I.setMatrixAt(i, O.matrix);
    });
    bad.add(I, screens(SC, true));
    // the same lie jumping from screen to screen
    const wm = new THREE.ShaderMaterial({
      uniforms: S,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      vertexShader:
        "attribute float o;varying float a;varying float b;void main(){a=uv.x;b=o;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}",
      fragmentShader:
        "uniform float uT;varying float a;varying float b;void main(){float p=fract(a-uT*.22-b);gl_FragColor=vec4(vec3(1.,.08,.07)*(.28+3.4*pow(p,14.)),1.);}",
    });
    for (let i = 0; i < 22; i++) {
      const a = near[i % near.length],
        b = near[(i * 5 + 9) % near.length];
      if (a === b) continue;
      const mid = a.clone().lerp(b, 0.5);
      mid.y += 9 + a.distanceTo(b) * 0.16;
      const t = new THREE.TubeGeometry(new THREE.QuadraticBezierCurve3(a, mid, b), 40, 0.075, 4);
      t.setAttribute("o", new THREE.Float32BufferAttribute(new Float32Array(t.attributes.position.count).fill(rnd()), 1));
      bad.add(new THREE.Mesh(t, wm));
    }
    // bot swarm
    const N = 620,
      p = new Float32Array(N * 3),
      o = new Float32Array(N);
    for (let i = 0; i < N; i++) {
      p[i * 3] = (rnd() - 0.5) * 86;
      p[i * 3 + 1] = 7 + rnd() * 46;
      p[i * 3 + 2] = 48 + rnd() * 118;
      o[i] = rnd();
    }
    const bg = new THREE.BufferGeometry();
    bg.setAttribute("position", new THREE.BufferAttribute(p, 3));
    bg.setAttribute("o", new THREE.BufferAttribute(o, 1));
    const pts = new THREE.Points(
      bg,
      new THREE.ShaderMaterial({
        uniforms: S,
        transparent: true,
        depthWrite: false,
        vertexShader:
          "attribute float o;uniform float uT;varying float k;void main(){vec3 p=position;float t=uT*.35+o*40.;p+=vec3(sin(t)*6.,sin(t*1.7)*2.5,cos(t*.8)*7.);k=.5+.5*sin(uT*4.+o*60.);vec4 v=viewMatrix*vec4(p,1.);gl_PointSize=clamp(190./-v.z,1.5,6.);gl_Position=projectionMatrix*v;}",
        fragmentShader: "varying float k;void main(){gl_FragColor=vec4(vec3(2.6,.14,.1)*(.35+k),1.);}",
      }),
    );
    pts.frustumCulled = false;
    bad.add(pts);
    // people on the causeway, faces lit by their phones
    const body = new THREE.MeshStandardMaterial({ color: "#0d0910", roughness: 0.95 }),
      P2 = [...Array(22)].map(() => [(rnd() - 0.5) * 4.6, 34 + rnd() * 118]);
    bad.add(
      many(
        new THREE.CapsuleGeometry(0.21, 0.42, 4, 10),
        body,
        22,
        (o, i) => {
          o.position.set(P2[i][0], 1.92, P2[i][1]);
          o.scale.set(1.05, 1, 0.7);
        },
        false,
      ),
    );
    bad.add(
      many(
        new THREE.CapsuleGeometry(0.085, 0.72, 3, 8),
        body,
        44,
        (o, i) => o.position.set(P2[i >> 1][0] + (i % 2 ? 0.11 : -0.11), 1.24, P2[i >> 1][1] + (i % 2 ? 0.08 : -0.06)),
        false,
      ),
    );
    bad.add(
      many(
        new THREE.CapsuleGeometry(0.06, 0.34, 3, 8),
        body,
        22,
        (o, i) => {
          o.position.set(P2[i][0] + 0.2, 1.98, P2[i][1] + 0.16);
          o.rotation.x = 1;
        },
        false,
      ),
    );
    bad.add(many(new THREE.SphereGeometry(0.13, 10, 8), body, 22, (o, i) => o.position.set(P2[i][0], 2.42, P2[i][1]), false));
    bad.add(
      many(new THREE.BoxGeometry(0.13, 0.22, 0.02), glow("#ff3a34", 4), 22, (o, i) => o.position.set(P2[i][0] + 0.1, 2.0, P2[i][1] + 0.34), false),
    );
  }

  /* ---------- the clean city's screens say what is true ---------- */
  {
    const L = [[6, 30, 33, -423, 56, 0]];
    city.add(screens(L, false));
    city.add(
      many(
        new THREE.BoxGeometry(1, 1, 1),
        new THREE.MeshBasicMaterial({ color: "#8fa3c4", fog: false }),
        L.length,
        (o, i) => {
          const [, x, y, z, w] = L[i];
          o.position.set(x, (y + w * 0.33) / 2, z - 3.2);
          o.scale.set(w * 1.06, y + w * 0.33, 6);
        },
        false,
      ),
    );
    city.add(
      many(
        new THREE.IcosahedronGeometry(1, 2),
        new THREE.MeshLambertMaterial({ color: "#6f8f5c", emissive: "#1b3326", fog: false }),
        420,
        (o, i) => {
          const k = 1.3 + rnd() * 1.7;
          o.position.set(-350 + i * 1.67 + rnd() * 2, 1.4 + k * 0.7, -421 + rnd() * 7);
          o.scale.set(k * 1.15, k * (1 + rnd() * 0.5), k);
        },
        false,
      ),
    );
  }

  const cases = cells.map((c, i) => i).filter(() => rnd() < 0.2);

  /* ---------- lights ---------- */
  const key = new THREE.DirectionalLight("#ffdccb", 2.2);
  key.position.set(-34, 46, 44);
  key.target.position.set(0, CY, 4);
  scene.add(key, key.target);
  key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048);
  Object.assign(key.shadow.camera, { left: -24, right: 24, top: 24, bottom: -24, near: 10, far: 140 });
  key.shadow.bias = -0.0006;
  key.shadow.normalBias = 0.04;
  key.shadow.radius = 3;
  const rim = new THREE.DirectionalLight("#ff8a66", 2.2);
  rim.position.set(40, 16, -90);
  scene.add(rim);
  const lamp = new THREE.PointLight("#ffdcb8", 0, 60, 1.6);
  scene.add(lamp);
  scene.add(new THREE.HemisphereLight("#8a78b8", "#5a3038", 0.5));

  /* ================= SCROLL ================= */
  // smooth curve through keys, with no overshoot
  function track(K) {
    const x = K.map((k) => k[0]),
      n = x.length,
      dim = Array.isArray(K[0][1]) ? K[0][1].length : 0,
      Y = K.map((k) => (dim ? k[1] : [k[1]])),
      D = dim || 1,
      M = [];
    for (let d = 0; d < D; d++) {
      const s = [],
        m = [];
      for (let i = 0; i < n - 1; i++) s.push((Y[i + 1][d] - Y[i][d]) / (x[i + 1] - x[i]));
      for (let i = 0; i < n; i++) {
        if (i === 0 || i === n - 1) {
          m.push(0);
          continue;
        }
        const a = s[i - 1],
          b = s[i];
        if (a * b <= 0) m.push(0);
        else {
          const h0 = x[i] - x[i - 1],
            h1 = x[i + 1] - x[i],
            w1 = 2 * h1 + h0,
            w2 = h1 + 2 * h0;
          m.push((w1 + w2) / (w1 / a + w2 / b));
        }
      }
      M.push(m);
    }
    const f = (s, d) => {
      if (s <= x[0]) return Y[0][d];
      if (s >= x[n - 1]) return Y[n - 1][d];
      let i = 0;
      while (s > x[i + 1]) i++;
      const h = x[i + 1] - x[i],
        t = (s - x[i]) / h,
        t2 = t * t,
        t3 = t2 * t;
      return (2 * t3 - 3 * t2 + 1) * Y[i][d] + (t3 - 2 * t2 + t) * h * M[d][i] + (3 * t2 - 2 * t3) * Y[i + 1][d] + (t3 - t2) * h * M[d][i + 1];
    };
    return dim ? (s) => Array.from({ length: D }, (_, d) => f(s, d)) : (s) => f(s, 0);
  }
  const near = (s, a) => {
    const t = (a * Math.PI) / 180,
      x = Math.cos(t) * 9.5,
      y = CY + Math.sin(t) * 9.5;
    return [s, [x - 0.7, y + 0.9, 8.3], [x, y, 0.8], -0.2, 34];
  };
  const EX = [5.4, 8.8, 12.2, 15.6, 19],
    EH = 22.6;
  const CAM = [
    // stop, camera, looking at, subject shift, lens
    [0, [-13, 7.5, 168], [-1, 17, 0], 0.17, 38],
    [1, [-5, 9.5, 104], [1, 15, 0], 0.16, 36],
    [2, [-4, 11.4, 38], [0, 12.6, 0], 0.22, 34],
    [3, [-6, 17, 25], [-4, 17, 0], -0.17, 34],
    near(3.85, 120),
    near(4.2, 105),
    near(4.55, 90),
    near(4.88, 75),
    [5.3, [-2.2, CY + 10.6, 15.6], [-1.1, CY + 8.9, 0.6], -0.2, 36],
    [7, [-2.8, CY + 10.9, 14.9], [-1.1, CY + 9.3, 0.6], -0.2, 36],
    [8, [-31, 17, 37], [0, 12.6, 8], 0.13, 36],
    ...[0, 1, 2, 3, 4].flatMap((i) => {
      const m = (RW[i][0] + RW[i][1]) / 2 + CY,
        z = EX[i] + ZF[i],
        d = [7.3, 6.8, 6.1, 6.2, 5.7][i];
      return [
        [8.72 + i, [-1.1, m + 0.8, z + d], [0, m - 0.1, z], i ? 0.18 : 0.2, 34],
        [9.2 + i, [-0.2, m + 0.5, z + d * 0.95], [0, m - 0.1, z], i ? 0.18 : 0.2, 34],
      ];
    }),
    [13.76, [-0.7, CY + 0.6, EH + 9.3], [0, CY + 0.1, EH + 2.2], 0.19, 34],
    [14.2, [-0.2, CY + 0.4, EH + 8.9], [0, CY + 0.1, EH + 2.2], 0.19, 34],
    [15, [2, 12.6, 37], [0, 12.5, 0], -0.2, 34],
    [15.4, [3, 12.6, 38], [0, 12.5, 0], -0.12, 34],
    [16, [4, 12.8, 33], [0, 12.5, -10], 0, 36],
    [16.55, [1.5, 12.8, 10], [0, 12.8, -40], 0.04, 40],
    [16.9, [-3.9, 12.9, -3.4], [6.3, 14.9, -17.6], 0.15, 48],
    [17.24, [-0.2, 13.6, -8.0], [7.6, 15.4, -14.4], 0.17, 42],
    [17.85, [3.6, 13.9, -11.3], [-9, 13.7, -11.3], -0.18, 38],
    [18.4, [3.0, 13.8, -11.5], [-9, 13.7, -11.5], -0.18, 38],
    [19.4, [3.4, 13.9, -23.5], [-9, 13.7, -23.3], -0.18, 38],
    [20.2, [2.9, 13.8, -23.7], [-9, 13.7, -23.5], -0.18, 38],
    [20.7, [0, 12.6, -1.6], [0, 12.5, -70], 0.2, 44],
    [21.2, [0, 12.6, -2.6], [0, 12.5, -70], 0.2, 42],
    [22, [0, 12.6, -9], [0, 12.5, -90], 0.2, 42],
    [22.45, [0, 12.6, -60], [0, 13, -170], 0.12, 50],
    [23, [0, 15, -128], [0, 34, -430], 0.12, 36],
    [23.45, [62, 30, -70], [0, 18, -330], 0.12, 38],
    [24, [33, 19, 74], [-3, 20, -60], 0.19, 42],
  ];
  const cp = track(CAM.map((k) => [k[0], k[1]])),
    cl = track(CAM.map((k) => [k[0], k[2]])),
    co = track(CAM.map((k) => [k[0], k[3]])),
    cf = track(CAM.map((k) => [k[0], k[4]]));
  const explode = track([
    [0, 0],
    [7.35, 0],
    [8.15, 1],
    [14.28, 1],
    [14.82, 0],
    [24, 0],
  ]);

  const marks = [...root.querySelectorAll("[data-s]")];
  let map = [];
  function measure() {
    const h = innerHeight;
    map = marks.map((e) => {
      const r = e.getBoundingClientRect();
      return [r.top + scrollY + Math.min(r.height, 1e9) / 2 - h / 2, +e.dataset.s];
    });
  }
  function sNow() {
    const y = scrollY;
    if (y <= map[0][0]) return 0;
    for (let i = 0; i < map.length - 1; i++)
      if (y < map[i + 1][0]) {
        let t = (y - map[i][0]) / (map[i + 1][0] - map[i][0]);
        return mix(map[i][1], map[i + 1][1], t);
      }
    return map.at(-1)[1];
  }

  /* ---------- output ---------- */
  const TIERS = [
    { dpr: 1.5, ref: 1024, bloom: 1, sh: 1 },
    { dpr: 1, ref: 640, bloom: 1, sh: 1 },
    { dpr: 0.8, ref: 384, bloom: 1, sh: 0 },
    { dpr: 0.65, ref: 256, bloom: 0, sh: 0 },
  ];
  let tier = 0;
  const rt = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: 4 });
  const composer = new EffectComposer(renderer, rt);
  composer.addPass(new RenderPass(scene, camera));
  const bloom = new UnrealBloomPass(new THREE.Vector2(4, 4), 0.34, 0.6, 1.35);
  composer.addPass(bloom);
  composer.addPass(new OutputPass());
  let W, H;
  function size() {
    W = innerWidth;
    H = innerHeight;
    const T = TIERS[tier];
    renderer.setPixelRatio(Math.min(devicePixelRatio, T.dpr));
    renderer.setSize(W, H, false);
    composer.setPixelRatio(renderer.getPixelRatio());
    composer.setSize(W, H);
    bloom.enabled = !!T.bloom;
    for (const m of [water, floor]) m.getRenderTarget().setSize(Math.round(T.ref * Math.min(1.7, W / H)), T.ref);
    renderer.shadowMap.autoUpdate = !!T.sh;
    renderer.shadowMap.needsUpdate = true;
    camera.aspect = W / H;
    measure();
  }
  addEventListener("resize", size, { signal: off.signal });
  const ro = new ResizeObserver(measure);
  ro.observe(root);

  const shade = (n) => {
    const d = document.createElement("div");
    d.className = `vault-shade vault-shade-${n}`;
    if (frozen === null) host.append(d);
    return d;
  };
  const shL = shade("l"),
    shR = shade("r");
  const COP = C("#ff7048"),
    P = C(PEARL),
    R = C(RED),
    tmp = new THREE.Color(),
    tmp2 = new THREE.Color(),
    fogBad = C("#3a0d14"),
    fogD = C("#b06a5e"),
    fogDawn = C("#dfe3ee"),
    fogIn = C("#120d16");
  let mx = 0,
    my = 0,
    px = 0,
    py = 0;
  addEventListener(
    "pointermove",
    (e) => {
      mx = e.clientX / innerWidth - 0.5;
      my = e.clientY / innerHeight - 0.5;
    },
    { passive: true, signal: off.signal },
  );

  const seen = [];
  function puzzle(i, q, k, red, T) {
    const id = q.toFixed(4) + k.toFixed(3) + red.toFixed(3) + (i === 4 && q > 0 && q < 1 ? T : "");
    if (seen[i] === id) return;
    seen[i] = id;
    PZ[i](q, k, red, T);
  }
  function pose(s, t) {
    const T = t;
    S.uT.value = T;
    // camera
    const p = cp(s),
      l = cl(s),
      tall = W / H < 1;
    let off = co(s);
    camera.position.fromArray(p);
    px += (mx - px) * 0.05;
    py += (my - py) * 0.05;
    const sway = frozen !== null ? 0 : 1;
    const reach = Math.hypot(p[0] - l[0], p[1] - l[1], p[2] - l[2]) * 0.022;
    camera.position.x += px * reach * sway;
    camera.position.y -= py * reach * 0.6 * sway;
    camera.lookAt(l[0], l[1], l[2]);
    const inLock = [0, 1, 2, 3, 4].reduce(
      (a, i) => Math.max(a, sm(8.5 + i, 8.72 + i, s) * (1 - sm(9.24 + i, 9.5 + i, s))),
      Math.max(
        sm(3.3, 3.8, s) * (1 - sm(7, 7.6, s)),
        sm(13.55, 13.76, s) * (1 - sm(14.25, 14.45, s)),
        0.8 * sm(8.5, 8.72, s) * (1 - sm(13.24, 13.5, s)),
      ),
    );
    const f = cf(s) * (tall ? 1 + 0.3 * inLock : 1);
    camera.fov = tall ? Math.min(74, (2 * Math.atan(Math.tan((f * Math.PI) / 360) * Math.min(1.9, 1.15 / (W / H))) * 180) / Math.PI) : f;
    const small = W <= 860;
    camera.setViewOffset(W, H, small ? 0 : -off * W, small ? H * 0.17 : 0, W, H);
    camera.updateProjectionMatrix();
    const dawn0 = sm(22, 23, s);
    shL.style.opacity = small ? 1 : clamp(off * 6) * mix(0.95, 0.8, dawn0);
    shR.style.opacity = small ? 0 : clamp(-off * 6) * 0.95;
    shL.style.transform = small ? "" : `scaleX(${mix(1, 0.66, inLock)})`;
    shR.style.transform = small ? "" : `scaleX(${mix(1, 0.72, sm(3.3, 3.8, s) * (1 - sm(20.2, 20.6, s)))})`;
    const cz = camera.position.z,
      within = Math.abs(camera.position.x) < 9 && cz < -3 && cz > -104;

    // sky
    const dawn = sm(19, 22, s),
      solved = [0, 1, 2, 3, 4].reduce((a, i) => a + sm(9.2 + i, 9.6 + i, s), 0) / 5,
      storm = mix(mix(0.4, 1, 1 - sm(1.2, 2.7, s)), 0.8, sm(6.8, 8.1, s)) * (1 - solved);
    S.uOut.value = sm(0.15, 1.7, s);
    S.uDawn.value = dawn;
    S.uBad.value = storm;
    bad.visible = s < 4;
    mStone.envMapIntensity = mix(1, 0.12, storm);
    mStone.color.set("#3b323e").multiplyScalar(mix(1, 0.35, storm));
    S.uSun.value.set(mix(0.36, 0.12, dawn), mix(0.035, 0.075, dawn), -1).normalize();

    // locks
    const ex = explode(s);
    uAO.value = 1 - ex * 0.85;
    const verdict = sm(14.72, 14.98, s),
      open = sm(15.35, 16.35, s),
      pass = sm(15.2, 15.45, s);
    const part = (i) => (i ? 7.5 * sm(8.42, 8.7, s) * (1 - sm(8.26 + i, 8.54 + i, s)) : 0); // rings still to come wait behind the camera
    rings.forEach((r, i) => {
      r.g.position.z = ex * EX[i] + part(i);
      const on = sm(9.22 + i, 9.45 + i, s) * (1 - sm(9.6 + i, 9.9 + i, s)),
        done = sm(9.24 + i, 9.56 + i, s),
        here = sm(8.35 + i, 8.72 + i, s),
        close = here * (1 - sm(9.24 + i, 9.45 + i, s));
      const turn =
        base[i] +
        (Math.sin(T * 0.13 + i * 1.9) * 0.1 + T * 0.01 * (i % 2 ? 1 : -1)) +
        (s < 8 ? s * 0.16 * (i % 2 ? -1 : 1) : 8 * 0.16 * (i % 2 ? -1 : 1));
      r.g.rotation.z = mix(mix(turn % (Math.PI * 2), Math.PI / 2 - HA, here), Math.PI / 2, done);
      const sweep = sm(9.22 + i, 9.58 + i, s),
        ill = sm(7.1, 8.1, s),
        u = r.edge.uniforms;
      u.p.value = sweep;
      u.k.value = ill;
      u.b.value = ((s < 8 ? 1 : 0.8) + on * 2.2 + verdict * 0.15) * mix(1, 0.6, close);
      puzzle(
        i,
        clamp((s - 8.76 - i) / 0.36),
        mix(mix(0.35, 0.8, sm(7.1, 8.1, s)), 1.25, close) * (1 - 0.45 * done) + on * 0.25,
        1 - sm(9.2 + i, 9.34 + i, s),
        T,
      );
      r.slit.color
        .copy(P)
        .lerp(R, ill * (1 - done))
        .multiplyScalar(mix(2.6 * (1 - 0.55 * ill * (1 - done)), 3.2, verdict) + on * 2.6 * done + verdict * 3);
    });
    hub.position.z = ex * EH + part(5);
    {
      const w = clamp((s - 13.82) / 0.34);
      hub.rotation.z = mix(0.6 + Math.sin(T * 0.1) * 0.12, Math.PI / 2, sm(13.45, 13.75, s)) - w * Math.PI * 2;
      dial.position.z = hub.position.z + hz + 0.005;
      LIT.forEach((m, k) => {
        const q = sm(k / RAN.length, (k + 0.9) / RAN.length, w);
        m.color.copy(P).multiplyScalar(RAN[k] ? mix(0.09, 1.5 + verdict, q) : mix(0.09, 0.03, q));
      });
    }
    hubMat.color
      .copy(P)
      .lerp(R, sm(7.1, 8.1, s) * (1 - sm(14.1, 14.2, s)))
      .multiplyScalar(2.6 - 1.4 * sm(7.1, 8.1, s) * (1 - sm(14.2, 14.7, s)) + verdict * 3);
    dark6.position.z = ex * 2.9;
    const sl = ex * EH + part(5) + 1.2;
    shaft.scale.z = shaftLines.scale.z = Math.max(0.01, sl);
    shaft.position.z = shaftLines.position.z = sl / 2 - 0.9;
    shaftLines.visible = ex > 0.02;
    // bolts: driven home while the door is shut; the four in the story move one by one
    for (let i = 0; i < NB; i++) {
      const a = (i / NB) * Math.PI * 2;
      let out = 1 - sm(15.25, 15.5, s) * (1 - sm(22.9, 23, s)),
        cr = 0,
        cw = 0.0;
      const j = LIE.indexOf(i);
      if (j >= 0) {
        const q = sm(3.0, 3.4, s) * (1 - sm(5.65 + j * 0.28, 5.85 + j * 0.28, s));
        out = Math.min(out, 1 - q);
        cr = sm(5.78 + j * 0.28, 5.9 + j * 0.28, s) * (1 - sm(14.2, 14.7, s)) * 9;
      }
      cw = Math.max(cw, verdict * (1 - pass) * 2, pass * 3 * (1 - sm(16.6, 17, s)));
      O.scale.set(1, 1, 1);
      O.rotation.set(0, 0, 0);
      polar(O, mix(8.95, 10.35, out), a, 0.72);
      O.updateMatrix();
      bolts.setMatrixAt(i, O.matrix);
      tmp
        .copy(P)
        .multiplyScalar(0.22 + cw)
        .add(tmp.clone().copy(R).multiplyScalar(cr));
      collars.setColorAt(i, tmp);
    }
    barrels.forEach((m, k) => {
      const q = sm(4.85 + k * 0.07, 5.1 + k * 0.07, s),
        near2 = sm(3, 3.6, s) * (1 - sm(7, 8, s));
      m.rotation.x = mix(0.25, 0.75, q) * Math.PI * 2;
      m.material.emissive.copy(tint(q * (1 - sm(14.2, 14.7, s)), mix(0.3, 1.15, near2)));
    });
    bolts.instanceMatrix.needsUpdate = true;
    collars.instanceColor.needsUpdate = true;
    seamMat.color.copy(P).multiplyScalar(1.05 + verdict * 2 + 3 * (1 - sm(0.6, 2, s)));
    const shut = sm(22.6, 22.9, s);
    door.rotation.y = -open * (1 - shut) * 1.86;

    // inside
    let hush = 0;
    inside.visible = floor.visible = s > 15.3 && s < 23.6;
    if (inside.visible) {
      for (let i = 0; i < NA; i++) {
        const lit = sm(15.55 + i * 0.05, 15.75 + i * 0.05, s),
          no = OFF.includes(i),
          res = sm(20.66 + i * 0.018, 20.7 + i * 0.018, s),
          dim = sm(20.35, 20.55, s) * (1 - res),
          hit = Math.exp(-(((s - 20.7 - i * 0.018) / 0.012) ** 2));
        tmp
          .copy(P)
          .multiplyScalar(lit * ((no ? mix(1.1, 0.015, res) : mix(1.1, 1.7, res)) * (1 - dim * (no ? 0.985 : 0.985)) + (no ? 0 : hit * 2.5)));
        arches.setColorAt(i, tmp);
      }
      arches.instanceColor.needsUpdate = true;
      const show = sm(16.1, 16.5, s) * (1 - sm(19.1, 19.5, s)),
        A = gA.array;
      A.fill(0);
      reposts.forEach((i) => {
        A[i * 3] = 0.35 * show;
        A[i * 3 + 1] = 0.2 * show;
        A[i * 3 + 2] = 0.14 * show;
      });
      {
        const z = 0.34 * show * (1 - 0.7 * sm(16.8, 17.1, s));
        repF.forEach((m) => {
          m.visible = z > 0.01;
          m.material.emissive.setScalar(z);
        });
      }
      // every copy lights up red, then the trace runs back up the tree to the first one
      NODE.forEach((n, k) => {
        const D = DEP[k],
          q = sm(16.3 + D * 0.07, 16.42 + D * 0.07, s) * show,
          b = sm(17.06 - D * 0.045, 17.1 - D * 0.045, s);
        tmp
          .copy(COP)
          .multiplyScalar(1.6)
          .lerp(tmp2.copy(P).multiplyScalar(k ? 0.25 : 2), b)
          .multiplyScalar(q);
        tmp.toArray(A, n.i * 3);
        if (k) {
          const f = nodeF[k];
          f.visible = q > 0.01;
          f.userData.set(0.03);
          f.children[0].material.emissive.setScalar(q * mix(0.95, 0.13, b));
        }
        const th = threads[k];
        if (th) {
          const g = sm(16.24 + D * 0.07, 16.42 + D * 0.07, s),
            fl = Math.exp(-(((s - (17.08 - D * 0.045)) / 0.022) ** 2)) * 4;
          th.geometry.setDrawRange(0, Math.floor((th.userData.n * g) / 3) * 3);
          th.visible = show > 0.02 && g > 0;
          th.material.color
            .copy(COP)
            .multiplyScalar(1.5)
            .lerp(tmp2.copy(P).multiplyScalar(1.15 + fl), b)
            .multiplyScalar(show);
        }
      });
      {
        const w = sm(16.3, 16.42, s) * show,
          q = sm(17.07, 17.17, s) * show,
          i = NODE[0].i,
          n = s > 17.05 ? 1 : Math.max(2, Math.round(mix(NP, 2, Math.round(clamp((s - 16.72) / 0.33) * 19) / 19)));
        if (n !== rootN) {
          rootN = n;
          rootT.userData.go();
        }
        cells[i].out = q * 1.5;
        setCell(i);
        rootF.visible = w > 0.01;
        rootF.userData.set(cells[i].out + 0.03);
        rootF.children[0].material.emissive.setScalar(w * mix(0.95, 1.1, q));
      }
      // one verdict, then every copy turns over
      const fv = sm(17.35, 17.7, s) * (1 - sm(19.0, 19.35, s));
      flips.forEach((f, k) => {
        f.g.visible = fv > 0.01;
        if (!f.g.visible) {
          if (cells[f.i].out) {
            cells[f.i].out = 0;
            setCell(f.i);
          }
          return;
        }
        const q = clamp((s - 17.85 - f.d * 0.22) / 0.11),
          on = sm(18.12, 18.16, s),
          hit = 1 + 0.9 * on * (1 - sm(18.14, 18.24, s)),
          o = (k === 4 ? 0.35 + 0.75 * sm(17.72, 17.84, s) * (1 - sm(17.98, 18.08, s)) : 0.35) * fv;
        cells[f.i].out = o;
        setCell(f.i);
        f.g.userData.set(o + 0.05);
        f.pl.material.emissive.setScalar((k === 4 ? 1.15 : 0.95) * fv * cut(q));
        if (f.bk) {
          f.bk.visible = on > 0;
          f.bk.material.color.copy(P).multiplyScalar(1.05 * fv * on * hit);
        }
        tmp
          .set("#ff8a5c")
          .multiplyScalar((1 - q) * 1.1)
          .lerp(tmp2.copy(P).multiplyScalar(k < 9 ? 0.7 : 0.12), on)
          .multiplyScalar(fv)
          .toArray(A, f.i * 3);
      });
      // the whole job runs round inside one frame; only an upload leaves it
      const run = sm(19.15, 19.4, s) * (1 - sm(20.35, 20.55, s)),
        loop = sm(19.4, 19.9, s),
        send = sm(19.93, 20.06, s) * run,
        N8 = loop * 8.6;
      JOB.forEach((f, k) => {
        f.g.visible = run > 0.01;
        if (run <= 0.01) {
          if (cells[f.i].out) {
            cells[f.i].out = 0;
            setCell(f.i);
          }
          return;
        }
        const on = sm(k * 0.85, k * 0.85 + 1.3, N8);
        cells[f.i].out = 0.14 * run;
        setCell(f.i);
        f.g.userData.set(cells[f.i].out + 0.03);
        f.g.children[0].material.emissive.setScalar(run * mix(0.07, 1, on));
        tmp
          .copy(P)
          .multiplyScalar(run * on * 0.25)
          .toArray(A, f.i * 3);
      });
      for (const [m, q] of [
        [loopL, loop],
        [outL, sm(19.9, 20, s)],
      ]) {
        m.visible = run > 0.01 && q > 0;
        m.geometry.setDrawRange(0, Math.floor((m.geometry.index.count * q) / 3) * 3);
        m.material.color.copy(P).multiplyScalar(run * 2);
      }
      cells[sendC].out = send * 1.1;
      setCell(sendC);
      sendF.visible = run > 0.01;
      sendF.userData.set(cells[sendC].out + 0.03);
      sendF.children[0].material.emissive.setScalar(run * mix(0.07, 1.05, send));
      if (run > 0)
        tmp
          .copy(P)
          .multiplyScalar(send * 1.6)
          .toArray(A, sendC * 3);
      // seventeen arches, one per test story: the hall goes dark and they are counted on
      hush = sm(20.4, 20.62, s) * (1 - sm(21.02, 21.3, s));
      iArch.envMapIntensity = iWall.envMapIntensity = mCell.envMapIntensity = mix(1, 0.12, hush);
      farMat.color.copy(farC).multiplyScalar(mix(1, 0.012, hush));
      // open cases ahead of you are red; each one clears as the sweep reaches it
      const crime = sm(21.12, 21.3, s);
      if (crime > 0) {
        const front = mix(-2, -112, sm(21.45, 22.25, s));
        for (const i of cases) {
          const z = cells[i].z,
            q = sm(-1.5, 1.5, z - front),
            fl = Math.exp(-((z - front) ** 2) / 14);
          tmp.copy(R).multiplyScalar((1 - q) * 9);
          tmp.r += q * 0.55 + fl * 2.4;
          tmp.g += q * 0.42 + fl * 1.8;
          tmp.b += q * 0.3 + fl * 1.2;
          tmp.multiplyScalar(crime).toArray(A, i * 3);
        }
      }
      gA.needsUpdate = true;
      box.instanceMatrix.needsUpdate = true;
      farMat.opacity = 1 - sm(21.9, 22.3, s);
      far.visible = farMat.opacity > 0.01;
      beamMat.uniforms.k.value = open * (1 - sm(16.2, 16.7, s));
    }
    lamp.intensity = s > 15.35 && s < 22.6 ? open * 8 : 0;
    lamp.position.set(within ? camera.position.x * 0.4 : 0, CY + 3, within ? cz - 7 : mix(-6, -12, sm(16.2, 17, s)));

    // what the camera can see
    outside.visible = leaf.visible = !within;
    pier.visible = s < 16.7 || s > 23.3;
    water.visible = !within || s > 21.4;
    city.visible = s > 21.3;
    mists.forEach((m, i) => {
      m.visible = (s > 1.6 && s < 16 && i < 5) || (s > 23.3 && i < 3);
      m.lookAt(camera.position.x, m.position.y, camera.position.z);
    });
    const inn = within ? 1 : 0;
    scene.fog.color.copy(fogD).lerp(fogDawn, dawn).lerp(fogBad, storm);
    if (inn) scene.fog.color.copy(fogIn).lerp(C("#c9977c"), sm(20.5, 22, s) * 0.18);
    scene.fog.density = inn ? 0.009 : 0.0034;
    shaftLines.material.color.copy(P).multiplyScalar(mix(2.2, 0.35, inLock));
    mSteel.envMapIntensity = mix(1, 0.4, inLock);
    tone.forEach((m) => (m.envMapIntensity = mix(1, 0.5, inLock)));
    bloom.strength = mix(0.34, 0.2, inLock);
    key.intensity = mix(mix(2.1, 0.75, storm), 2.4, dawn) * mix(1, 0.12, inLock);
    rim.intensity = mix(2.2, 0.7, dawn) * mix(1, 0.12, inLock) * (inn ? 0.2 : 1);
    if (inn) {
      key.intensity *= 0.35 * (1 - 0.9 * hush);
      rim.intensity *= 1 - 0.9 * hush;
      lamp.intensity *= 1 - 0.85 * hush;
    }
    dome.position.copy(camera.position);
    renderer.toneMappingExposure = mix(1.08, 0.92, dawn);
  }

  /* ---------- loop, stepping quality down if the machine struggles ---------- */
  let cur = 0,
    last = 0,
    warm = 0;
  const once = () => {
    size();
    cur = frozen ?? sNow();
  };
  once();
  canvas.addEventListener(
    "webglcontextlost",
    (e) => {
      e.preventDefault();
      if (!dead) onFail();
    },
    { signal: off.signal },
  );
  const copy = marks.map((e) => [e.firstElementChild, +e.dataset.s, 1, 0, e]).filter((c) => c[0]);
  const answers = [...root.querySelectorAll(".v-ans")].map((e) => [e, +e.dataset.a]);
  function words() {
    const a0 = W <= 860 ? 0.42 : 0.3;
    for (const c of copy) {
      c[3] = (map.find((m) => m[1] === c[1]) || [0])[0];
      const a = c[4].classList.contains("v-lock") ? 0.8 : a0,
        o = +(1 - sm(a, a + 0.18, Math.abs(scrollY - c[3]) / H)).toFixed(2);
      if (o !== c[2]) {
        c[2] = o;
        c[0].style.opacity = o;
      }
    }
    for (const [e, i] of answers) {
      const v = sm(i, i + 0.09, cur).toFixed(2);
      if (e.v !== v) {
        e.v = v;
        e.style.opacity = v;
        e.style.transform = `translateY(${(1 - v) * 10}px)`;
      }
    }
  }
  const times = [];
  let settle = 0;
  let spent = 0;
  let raf = 0;
  function frame(now) {
    raf = requestAnimationFrame(frame);
    if (document.hidden) {
      last = 0;
      return;
    }
    const dt = last ? now - last : 16;
    last = now;
    const goal = frozen ?? sNow();
    cur += (goal - cur) * (1 - Math.exp(-dt / 170));
    if (Math.abs(goal - cur) < 0.0004) cur = goal;
    if (frozen === null) words();
    renderer.info.reset();
    pose(cur, frozen !== null ? 12 : now / 1000);
    composer.render(dt / 1000);
    warm++;
    if (warm === 3) {
      canvas.dataset.tier = String(tier);
      onReady();
    }
    // Let each quality level settle, then judge it by its typical frame over fifty frames or three
    // seconds, so a single hitch (a shader compiling) costs nothing and a very slow machine is still caught.
    if (dt > 3000) return;
    settle += dt;
    if (warm <= 40 && settle < 1500) return;
    times.push(dt);
    spent += dt;
    if (times.length < 50 && (spent < 3000 || times.length < 5)) return;
    const typical = times.sort((a, b) => a - b)[times.length >> 1];
    times.length = spent = 0;
    if (frozen !== null) return;
    // Far too slow for any level (no graphics chip): go straight to the still images.
    if (typical > 200) onFail();
    else if (typical > 25 && tier < 3) {
      tier++;
      canvas.dataset.tier = String(tier);
      size();
      warm = 3;
      settle = 0;
    } else if (typical > 70) onFail();
  }
  raf = requestAnimationFrame(frame);

  return () => {
    dead = true;
    cancelAnimationFrame(raf);
    off.abort();
    ro.disconnect();
    for (const c of copy) c[0].style.opacity = "";
    for (const [e] of answers) {
      e.style.opacity = "";
      e.style.transform = "";
    }
    scene.traverse((o) => {
      o.geometry?.dispose();
      for (const m of [o.material].flat())
        if (m) {
          for (const v of Object.values(m)) if (v?.isTexture) v.dispose();
          m.dispose();
        }
    });
    water.dispose();
    floor.dispose();
    composer.dispose();
    rt.dispose();
    renderer.dispose();
    renderer.forceContextLoss();
    canvas.remove();
    shL.remove();
    shR.remove();
  };
}
