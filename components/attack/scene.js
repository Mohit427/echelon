/*
 * Attack the City: a judge launches a lie on a made-up island city, pushes it further, turns five rings
 * (one per agent) to line them up, and fires at the first post.
 *
 * The answers, the verdict and the minutes come from Echelon's engine (engine/attack/run.ts), through `check`.
 * How the lie crosses the city, and the people it reaches, are drawn here (spread). Everything on screen is a function of the attack's own clock, `at`.
 *
 * In the address: ?t=0..34 holds one moment, ?t=-1 the opening; pic, who and lie fill in the form.
 */
import * as THREE from "three";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";
import { Reflector } from "three/addons/objects/Reflector.js";
import { LIES, photoFor } from "@/engine/attack/lies";
import { stampLie } from "@/lib/attackPhoto";
import { pct, VERDICT } from "@/lib/verdict";

/**
 * @param {object} o
 * @param {HTMLElement} o.root the page, holding the [data-el] panels
 * @param {HTMLElement} o.host where the canvas goes
 * @param {string} o.face CSS family for Latin lettering
 * @param {string} o.hindi CSS family for Hindi lettering
 * @param {(input: import("@/workers/protocol").AttackInput) => Promise<import("@/engine/attack/run").AttackResult>} o.check runs the attack through the engine
 * @param {() => void} o.onReady the first frames are on screen
 * @returns {() => void} removes everything again
 */
export function mountAttack({ root, host, face: FACE, hindi: HINDI, check, onReady }) {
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
  const Q = new URLSearchParams(location.search),
    frozen = Q.has("t") ? +Q.get("t") : null;
  const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const PEARL = "#ffe2c4",
    RED = "#ff1d18";

  /* ---------- renderer ---------- */
  const canvas = document.createElement("canvas");
  canvas.className = "atk-stage";
  host.append(canvas);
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
  const solveV =
    "varying vec3 q;void main(){vec4 p=vec4(position,1.);\n#ifdef USE_INSTANCING\np=instanceMatrix*p;\n#endif\nq=p.xyz;gl_Position=projectionMatrix*modelViewMatrix*p;}";
  const solveF =
    "uniform float p,k,b;varying vec3 q;void main(){float a=abs(atan(q.y,q.x))/3.14159,e=p*1.08-.04;float s=smoothstep(e+.012,e-.012,a);vec3 c=mix(mix(vec3(1.,.76,.55)*b,vec3(1.35,.0,.012),k),vec3(1.,.76,.55)*(b+.9),s*step(.001,p));c+=vec3(5.,3.6,2.4)*exp(-abs(a-e)*34.)*step(.001,p)*step(p,.999);gl_FragColor=vec4(c,1.);}";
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

  /* ================= THE CITY ================= */
  // a round island: ring streets, seven avenues, a harbour bitten out of the near side
  const TAU = Math.PI * 2,
    R0 = 18,
    STEP = 17,
    BANDS = 8,
    RC = R0 + STEP * BANDS,
    AVE = 7,
    HB = 1.12,
    HBW = 0.2,
    FAR = 99;
  const inHarbour = (r, a) => r > 88 && Math.abs(a - HB) < HBW + (r - 88) * 0.0022;
  const PLACES = ["Lakeside Colony", "Harbour Road", "Old Port", "Tannery Road", "Orrin Market", "Ashvali", "Dunmere Ridge"];
  const placeOf = (n) => (n.lamp ? "the port office" : PLACES[Math.floor((((Math.atan2(n.z, n.x) + TAU) % TAU) / TAU) * AVE) % AVE]);
  const nodes = [],
    parts = []; // one node per building; parts are its boxes
  const box = (id, x, y, z, w, h, d, ry) => parts.push({ id, x, y, z, w, h, d, ry });
  for (let k = 0; k < BANDS; k++) {
    const r = R0 + STEP * k + STEP / 2,
      n = Math.max(7, Math.round((TAU * r) / 16 / AVE) * AVE);
    for (let j = 0; j < n; j++) {
      const a0 = (j / n) * TAU,
        cell = TAU / n;
      const split = r * cell > 14 && rnd() < 0.62 ? 2 : 1;
      for (let q = 0; q < split; q++)
        for (let u = 0; u < (rnd() < 0.3 ? 2 : 1); u++) {
          const a = (a0 + (cell * (q + 0.5)) / split + (j % (n / AVE) === 0 ? 0.5 / r : 0)) % TAU;
          if (inHarbour(r + 7, a) || inHarbour(r - 7, a) || rnd() < 0.035) continue;
          const two = u || 0,
            ww = (r * cell - 3.4) / split - 1,
            dd = (STEP - 5) * (rnd() * 0.25 + 0.72),
            rr = r + (rnd() - 0.5) * 1.6;
          if (two) break;
          const core = Math.exp(-(r * r) / 4200),
            h = Math.min(68, 8 + rnd() * 13 + core * (8 + rnd() * rnd() * 62) + (rnd() < 0.06 ? 18 : 0)),
            w = Math.min(ww, 13),
            x = Math.cos(a) * rr,
            z = Math.sin(a) * rr,
            ry = -a + Math.PI / 2;
          const id = nodes.length;
          let y = 2,
            top = [w, dd];
          const tiers = h > 42 ? 3 : h > 25 ? 2 : 1;
          for (let t = 0; t < tiers; t++) {
            const hh = h * (tiers === 1 ? 1 : tiers === 2 ? [0.68, 0.32][t] : [0.56, 0.3, 0.14][t]);
            box(id, x, y, z, top[0], hh, top[1], ry);
            y += hh;
            if (t < tiers - 1) top = top.map((v) => v * 0.74);
          }
          if (h > 46 && rnd() < 0.7) box(id, x, y, z, 0.7, 8 + rnd() * 10, 0.7, ry);
          else if (top[0] > 5)
            ((top.ac = parts.length),
              box(id, x + Math.cos(a) * top[1] * 0.2, y, z + Math.sin(a) * top[1] * 0.2, top[0] * 0.34, 1.6 + rnd() * 1.6, top[1] * 0.3, ry));
          nodes.push({ x, z, y, h, w: top[0], d: top[1], bw: w, bd: dd, ry, a, r, tiers, ac: top.ac ?? -1 });
        }
    }
  }
  // the tower in the middle carries the lie on a moving band of light
  {
    const id = nodes.length;
    box(id, 0, 2, 0, 15, 66, 15, 0.4);
    box(id, 0, 68, 0, 11, 30, 11, 0.4);
    box(id, 0, 98, 0, 0.9, 14, 0.9, 0);
    nodes.push({ x: 0, z: 0, y: 98, h: 96, w: 6, d: 6, bw: 15, bd: 15, ry: 0.4, a: 0, r: 0, tiers: 9 });
  }
  // the port office: a lighthouse at the end of the breakwater
  const LX = Math.cos(0.86) * 186,
    LZ = Math.sin(0.86) * 186,
    LAMP = nodes.length;
  nodes.push({ x: LX, z: LZ, y: 30.1, h: 28, w: 5, d: 5, bw: 8, bd: 8, ry: 0, a: 0.86, r: 186, tiers: 9, lamp: true });
  const NN = nodes.length,
    D2 = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
  const roofAt = (x, z, pad = 5) => {
    let h = 2;
    for (const n of nodes) if (Math.hypot(n.x - x, n.z - z) < Math.max(n.bw, n.bd) * 0.62 + pad) h = Math.max(h, n.y);
    return h;
  };

  const U = {
    ...S,
    uAt: { value: 0 },
    uSrc: { value: V(0, 0, 0) },
    uFront: { value: -50 },
    uClean: { value: 0 },
    uScan: { value: V(0, -1, 0) },
    uTr: { value: -1 },
    uGone: { value: 0 },
    uField: { value: null },
    uTick: { value: null },
    uTickW: { value: 1 },
    map: { value: null },
    uFail: { value: 0 },
    uStr: { value: -5 },
    uHov: { value: V(0, 0, -1) },
  };
  const STATE = `uniform float uAt;uniform vec3 uSrc;uniform float uFront;uniform vec3 uScan;
float cleaned(vec3 w){return smoothstep(0.,9.,uFront-distance(w.xz,uSrc.xz));}
float frontGlow(vec3 w){float d=uFront-distance(w.xz,uSrc.xz);return exp(-d*d*.02)*step(-40.,uFront)*step(uFront,420.);}
float scanAt(vec3 w){float q=uScan.y;if(q<0.)return 0.;float m=uScan.x,d;
  if(m<.5)d=w.y-mix(0.,100.,q);else if(m<1.5)d=length(w.xz)-mix(165.,0.,q);else if(m<2.5)d=distance(w.xz,vec2(${LX.toFixed(1)},${LZ.toFixed(1)}))-mix(0.,350.,q);
  else if(m<3.5)d=distance(w.xz,uSrc.xz)-mix(0.,290.,q);else d=w.x-mix(-165.,165.,q);
  float s=exp(-d*d*.09)+.22*exp(-max(d,0.)*.09)*step(0.,d)*step(m,.5)*0.+.05*exp(-max(-d,0.)*.05)*step(d,0.);return s*smoothstep(0.,.06,q)*smoothstep(1.,.9,q);}
`;
  const cityMat = new THREE.ShaderMaterial({
    uniforms: U,
    vertexShader: `attribute float iT;varying float T;varying vec3 w;varying vec3 n;varying vec3 l;varying vec3 ln;varying float r;varying vec2 hw;uniform vec3 uHov;varying float hv;
 void main(){hv=step(distance(instanceMatrix[3].xz,uHov.xy),uHov.z);mat3 k=mat3(instanceMatrix);vec3 sc=vec3(length(k[0]),length(k[1]),length(k[2]));vec4 p=modelMatrix*instanceMatrix*vec4(position,1.);w=p.xyz;l=position*sc;hw=sc.xz*.5;ln=normal;n=normalize(k*normal);T=iT;r=fract(instanceMatrix[3][0]*1.73+instanceMatrix[3][2]*.37);gl_Position=projectionMatrix*viewMatrix*p;}`,
    fragmentShader:
      SKY +
      STATE +
      `varying float T;varying vec3 w;varying vec3 n;varying vec3 l;varying vec3 ln;varying float r;varying vec2 hw;varying float hv;
 void main(){bool side=abs(ln.x)>.5;float a=side?l.z:l.x,half_=side?hw.y:hw.x;float wall=step(abs(ln.y),.5),roof=step(.5,ln.y);
  vec2 g=vec2(a/1.25,l.y/2.1);vec2 id=floor(g)+floor(ln.xz*7.),f=fract(g);float glassy=step(.62,r);
  float win=mix(step(.2,f.x)*step(f.x,.8)*step(.28,f.y)*step(f.y,.74),step(.06,f.x)*step(.16,f.y),glassy)*wall*step(abs(a),half_-.35);
  float lod=smoothstep(.28,.75,max(fwidth(a)/1.25,fwidth(l.y)/2.1));win*=1.-lod;float far_=lod*wall; // windows too small to draw become an even glow, so they never flicker
  float t=uAt-T,inf=smoothstep(0.,1.1,t),cl=cleaned(w);inf*=1.-cl;
  float h1=h2(id+r*91.),h22=h2(id.yx+r*7.);
  // night: warm windows, blue-violet walls
  float street=exp(-(w.y-2.)*.085);
  vec3 dusk=sky(normalize(vec3(n.x,.12,n.z)));
  vec3 calm=vec3(.012,.010,.022)*(1.+.6*r)+dusk*.055*wall+vec3(.16,.085,.05)*street*.55;
  calm+=win*step(.56,h1)*mix(vec3(1.,.55,.25),vec3(.75,.72,.95),step(.8,h22))*mix(.25,1.05,h22);
  calm+=far_*vec3(.17,.105,.065)*(.7+.6*r);calm+=roof*(dusk*.05+vec3(.012,.010,.02));
  // red: every screen says the same thing
  vec3 bad=vec3(.020,.006,.011)+vec3(.42,.018,.020)*street*(.55+.45*vn(vec2(a*.2,w.y*.12+uT*.3)));
  float fl=.62+.38*sin(uT*3.+r*40.+h1*9.);bad+=win*step(.40,h1)*mix(vec3(1.9,.07,.05)*fl,vec3(1.1,.36,.18),step(.82,h22))*mix(.35,1.,h22);bad+=far_*vec3(.36,.035,.025);bad+=roof*vec3(.07,.006,.009);
  // morning
  vec3 v=normalize(w-cameraPosition),R=reflect(v,n);float sun=max(dot(n,normalize(vec3(-.62,.46,.6))),0.);
  vec3 stone=mix(vec3(.66,.55,.47),vec3(.80,.75,.70),fract(r*7.));vec3 day=stone*(vec3(.15,.19,.29)+vec3(1.28,.94,.64)*sun);
  vec3 refl=sky(normalize(vec3(R.x,abs(R.y)+.1+.3*fract(r*13.),R.z)))*mix(.42,.72,h1)+vec3(1.,.8,.55)*sun*.2;
  day=mix(day,refl,win*mix(.7,.9,glassy));day=mix(day,mix(day,refl,.42),far_);day+=win*step(.84,h1)*vec3(.8,.45,.18);day*=.66+.34*smoothstep(0.,26.,w.y);
  vec3 c=mix(mix(calm,bad,inf),day,cl*uDawn);
  c=mix(c,calm*1.5+win*vec3(.5,.36,.22),cl*(1.-uDawn)*.8);
  // the moment it is hit: a red flood runs down from the roof
  float hit=exp(-pow((t-.35)*2.6,2.))*(1.-cl);c+=vec3(2.6,.10,.07)*hit*(.25+win*.9)*smoothstep(0.,1.,t*1.4-(1.-clamp(w.y/50.,0.,1.))*.6);
  float edge=smoothstep(.34,.08,half_-abs(a))*wall;
  c+=vec3(1.,.78,.58)*frontGlow(w)*(.55+win*1.5+edge);c+=vec3(1.,.8,.62)*scanAt(w)*(.42+win*1.1+edge*.6);
  c+=hv*(vec3(1.,.62,.42)*(.16+edge*1.3+win*.5+roof*.4));float D=length(w-cameraPosition);vec3 dd=(w-cameraPosition)/D;vec3 hz=sky(normalize(vec3(dd.x,.015,dd.z)));
  c=mix(c,hz*mix(.55,.8,uDawn),max(1.-exp(-pow(D*.00095,2.4)),smoothstep(420.,820.,D)*.86));gl_FragColor=vec4(c,1.);}`,
  });
  const unit = new THREE.BoxGeometry(1, 1, 1);
  unit.translate(0, 0.5, 0);
  const city = new THREE.InstancedMesh(unit.clone(), cityMat, parts.length);
  city.frustumCulled = false;
  const cityT = new THREE.InstancedBufferAttribute(new Float32Array(parts.length).fill(1e4), 1);
  city.geometry.setAttribute("iT", cityT);
  parts.forEach((p, i) => {
    O.position.set(p.x, p.y, p.z);
    O.rotation.set(0, p.ry, 0);
    O.scale.set(p.w, p.h, p.d);
    O.updateMatrix();
    city.setMatrixAt(i, O.matrix);
  });
  scene.add(city);
  city.computeBoundingSphere();
  // the mainland, far across the water
  {
    const g = unit.clone(),
      n = 420;
    g.setAttribute("iT", new THREE.InstancedBufferAttribute(new Float32Array(n).fill(1e4), 1));
    const I = new THREE.InstancedMesh(g, cityMat, n);
    I.frustumCulled = false;
    for (let i = 0; i < n; i++) {
      const a = rnd() * TAU,
        r = 620 + rnd() * 260,
        c = Math.pow(Math.abs(Math.sin(a * 2.5 + 1)), 3),
        b = 10 + rnd() * 14;
      O.position.set(Math.cos(a) * r, -1, Math.sin(a) * r);
      O.rotation.set(0, rnd() * 3, 0);
      O.scale.set(b, 8 + rnd() * 22 + c * rnd() * 70, b);
      O.updateMatrix();
      I.setMatrixAt(i, O.matrix);
    }
    scene.add(I);
    const l = new THREE.Mesh(
      new THREE.RingGeometry(600, 930, 160).rotateX(-Math.PI / 2),
      new THREE.ShaderMaterial({
        uniforms: U,
        vertexShader: "varying vec3 w;void main(){w=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}",
        fragmentShader: SKY + "varying vec3 w;void main(){vec3 d=normalize(w-cameraPosition);d.y=.015;gl_FragColor=vec4(sky(normalize(d))*.45,1.);}",
      }),
    );
    l.position.y = 0.6;
    scene.add(l);
  }

  /* ---------- the ground: streets with moving traffic, coloured by who has been reached ---------- */
  const FN = 112,
    field = new Uint16Array(FN * FN),
    fieldT = new THREE.DataTexture(field, FN, FN, THREE.RedFormat, THREE.HalfFloatType);
  fieldT.minFilter = fieldT.magFilter = THREE.LinearFilter;
  U.uField.value = fieldT;
  const nearN = new Int16Array(FN * FN);
  for (let j = 0; j < FN; j++)
    for (let i = 0; i < FN; i++) {
      const x = ((i + 0.5) / FN) * 400 - 200,
        z = ((j + 0.5) / FN) * 400 - 200;
      let b = 1e9;
      nodes.forEach((n, k) => {
        const d = (n.x - x) ** 2 + (n.z - z) ** 2;
        if (d < b) {
          b = d;
          nearN[j * FN + i] = k;
        }
      });
    }
  {
    const sh = new THREE.Shape(),
      pt = (r, a) => [Math.cos(a) * r, Math.sin(a) * r],
      RE = RC + 5,
      ed = (r) => HBW + (r - 88) * 0.0022 - 0.012;
    sh.moveTo(...pt(RE, HB + ed(RE)));
    for (let i = 1; i <= 160; i++) sh.lineTo(...pt(RE, HB + ed(RE) + ((TAU - 2 * ed(RE)) * i) / 160));
    for (let i = 0; i <= 10; i++) sh.lineTo(...pt(mix(RE, 90, i / 10), HB - ed(mix(RE, 90, i / 10))));
    for (let i = 0; i <= 10; i++) sh.lineTo(...pt(mix(90, RE, i / 10), HB + ed(mix(90, RE, i / 10))));
    const g = new THREE.ExtrudeGeometry(sh, { depth: 3, bevelEnabled: false, curveSegments: 1 });
    g.rotateX(Math.PI / 2);
    g.translate(0, 2, 0);
    const gm = new THREE.ShaderMaterial({
      uniforms: U,
      vertexShader:
        "varying vec3 w;varying float up;void main(){w=(modelMatrix*vec4(position,1.)).xyz;up=normal.y;gl_Position=projectionMatrix*viewMatrix*vec4(w,1.);}",
      fragmentShader:
        SKY +
        STATE +
        `uniform sampler2D uField;varying vec3 w;varying float up;void main(){float r=length(w.xz),a=atan(w.z,w.x);float T=texture2D(uField,w.xz/400.+.5).r;float cl=cleaned(w),inf=smoothstep(0.,1.2,uAt-T)*(1.-cl);
  float k=(r-${R0}.)/${STEP}.,ring=abs(fract(k+.5)-.5)*${STEP}.;float av=abs(fract(a/6.28319*7.+.5)-.5)/7.*6.28319*r;float road=min(ring,av);
  float asph=smoothstep(2.6,1.9,road);vec3 c=mix(vec3(.030,.022,.036),vec3(.016,.012,.020),asph);
  vec3 lamp=mix(vec3(.62,.32,.16),vec3(1.05,.045,.045),inf);c+=lamp*(.16+.30*exp(-road*.45))*(.7+.3*vn(w.xz*.12));
  // cars: two lanes, head and tail lights
  bool rg=ring<av;float s=rg?a*r:r,lane=rg?(fract(k+.5)-.5):(fract(a/6.28319*7.+.5)-.5);float dir=sign(lane);float off=abs((rg?ring:av)-.95);
  float idk=rg?floor(k+.5):floor(a/6.28319*7.+.5)+20.;float sp=(rg?s/7.:s/8.)-dir*uT*(.55+.3*h2(vec2(idk,3.)));float car=step(.45,h2(vec2(floor(sp),idk+dir)));float ff=fract(sp);
  float dot_=smoothstep(.42,.1,off)*smoothstep(.16,.04,abs(ff-.5))*car;c+=dot_*(dir>0.?vec3(1.9,1.25,.8):vec3(1.9,.12,.08))*(1.-.75*cl*uDawn);
  vec3 day=mix(vec3(.44,.40,.36),vec3(.25,.25,.28),asph)*(.85+.3*vn(w.xz*.3));day=mix(day,vec3(.20,.30,.15),step(.5,vn(w.xz*.09+3.))*smoothstep(4.,5.,road)*.55);c=mix(c,day+dot_*.4,cl*uDawn);
  c+=vec3(1.,.78,.58)*frontGlow(w)*1.1+vec3(1.,.8,.62)*scanAt(w)*.75;
  if(up<.5)c=mix(vec3(.02,.013,.024),vec3(.35,.3,.27),cl*uDawn)+smoothstep(1.4,1.9,w.y)*vec3(1.,.72,.48)*(1.-.6*uDawn);
  gl_FragColor=vec4(c,1.);}`,
    });
    scene.add(new THREE.Mesh(g, gm));
  }
  // breakwater and lighthouse
  const stoneM = new THREE.MeshStandardMaterial({ color: "#4a3e4a", roughness: 0.75, metalness: 0.1, envMap: envOut }),
    lampM = glow(PEARL, 3),
    lampRim = glow(PEARL, 1.4);
  {
    const c = new THREE.CatmullRomCurve3([V(Math.cos(0.72) * 157, 1, Math.sin(0.72) * 157), V(Math.cos(0.76) * 174, 1, Math.sin(0.76) * 174), V(LX, 1, LZ)]);
    const pts = c.getPoints(24);
    scene.add(
      many(
        new THREE.BoxGeometry(5, 3, 3.4),
        stoneM,
        24,
        (o, i) => {
          o.position.copy(pts[i]).setY(0.6);
          o.lookAt(pts[i + 1].x, 0.6, pts[i + 1].z);
        },
        false,
      ),
    );
    const bs = mesh(new THREE.CylinderGeometry(9, 10.5, 4, 40), stoneM, false);
    bs.position.set(LX, 1, LZ);
    scene.add(bs);
    const L = new THREE.Group();
    L.position.set(LX, 3, LZ);
    scene.add(L);
    const add = (g, m, y) => {
      const x = mesh(g, m, false);
      x.position.y = y;
      L.add(x);
      return x;
    };
    const wh = new THREE.MeshStandardMaterial({ color: "#cdbfc0", roughness: 0.6, envMap: envOut });
    add(new THREE.CylinderGeometry(2.7, 4.4, 26, 40), wh, 13);
    for (const y of [7, 15, 23]) add(new THREE.CylinderGeometry(4.02 - y * 0.066, 4.12 - y * 0.066, 2, 40), stoneM, y);
    add(new THREE.CylinderGeometry(5.2, 4.4, 1, 40), stoneM, 26.6);
    add(new THREE.TorusGeometry(5.1, 0.09, 8, 60).rotateX(Math.PI / 2), lampRim, 28.4);
    add(new THREE.CylinderGeometry(2, 2, 4.2, 24), lampM, 29.2);
    add(new THREE.ConeGeometry(3, 2.6, 32), stoneM, 32.6);
  }
  const beamV =
    "varying vec2 q;varying vec3 n;varying vec3 v;void main(){q=uv;n=normalize(normalMatrix*normal);vec4 m=modelViewMatrix*vec4(position,1.);v=normalize(-m.xyz);gl_Position=projectionMatrix*m;}";
  const shaftMat = (col, pow = 1.6) =>
    new THREE.ShaderMaterial({
      uniforms: { k: { value: 0 }, c: { value: C(col) } },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      vertexShader: beamV,
      fragmentShader: `uniform float k;uniform vec3 c;varying vec2 q;varying vec3 n;varying vec3 v;void main(){gl_FragColor=vec4(c*k*pow(clamp(q.y,0.,1.),${pow.toFixed(2)})*pow(abs(dot(n,v)),2.),1.);}`,
    });
  const lightBeamM = shaftMat("#ffd9ae", 2.4),
    lightBeam = new THREE.Group();
  lightBeam.position.set(LX, 32.4, LZ);
  scene.add(lightBeam);
  {
    const g = new THREE.CylinderGeometry(0.9, 13, 210, 32, 1, true);
    g.translate(0, -105, 0);
    g.rotateX(-Math.PI / 2);
    for (const e of [0, Math.PI]) {
      const m = new THREE.Mesh(g, lightBeamM);
      m.rotation.y = e;
      m.frustumCulled = false;
      lightBeam.add(m);
    }
  }

  /* ---------- the moving band of light on the tower, and the screens: they all repeat the lie ---------- */
  const FONT = `${FACE},${HINDI},Arial,sans-serif`;
  const tick = document.createElement("canvas");
  tick.width = 3520;
  tick.height = 320;
  const tickT = new THREE.CanvasTexture(tick);
  tickT.colorSpace = THREE.SRGBColorSpace;
  tickT.wrapS = THREE.RepeatWrapping;
  tickT.anisotropy = 8;
  U.uTick.value = tickT;
  const band = new THREE.Mesh(
    new THREE.CylinderGeometry(21, 21, 12, 128, 1, true),
    new THREE.ShaderMaterial({
      uniforms: U,
      vertexShader: "varying vec2 q;void main(){q=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}",
      fragmentShader:
        "uniform float uT,uAt,uTickW,uClean,uFail;uniform sampler2D uTick;varying vec2 q;" +
        SKY.slice(SKY.indexOf("float h2"), SKY.indexOf("float vn")) +
        `void main(){float bad=smoothstep(4.,6.,uAt)*(1.-uClean);float T=floor(uT*9.);float tear=(h2(vec2(floor(q.y*14.),T))-.5)*.012*exp(-(uAt-5.)*(uAt-5.)*2.25);
  float x=q.x+tear+uT*.012;vec3 t=texture2D(uTick,vec2(x,q.y)).rgb;float e=min(q.y,1.-q.y);float lum=t.r;
  vec3 c=mix(vec3(.05,.018,.05),vec3(.16,.006,.012),bad)+lum*mix(vec3(1.25,.95,.72),vec3(2.2,.34,.26),bad);c*=.88+.12*sin(q.y*260.);c+=smoothstep(.05,.02,e)*mix(vec3(1.4,.95,.65),vec3(2.4,.1,.08),bad);gl_FragColor=vec4(c,1.);}`,
    }),
  );
  band.position.y = 84;
  scene.add(band);
  {
    const m = metal("#4a4d5e", 0.3, { aniso: 0 });
    scene.add(
      many(
        new THREE.BoxGeometry(16, 0.7, 0.7),
        m,
        12,
        (o, i) => {
          const a = ((i % 6) / 6) * TAU;
          o.position.set(Math.cos(a) * 12.5, 84 + (i < 6 ? -6.2 : 6.2), Math.sin(a) * 12.5);
          o.rotation.y = -a;
        },
        false,
      ),
    );
    for (const y of [-6.4, 6.4]) {
      const r = mesh(lathe(ringP(19.6, 21.8, -0.45, 0.45, 0.15), 96), m, false);
      r.rotation.x = Math.PI / 2;
      r.position.y = 84 + y;
      scene.add(r);
    }
  }
  const sheet = document.createElement("canvas");
  sheet.width = 1024;
  sheet.height = 1280;
  const atlas = new THREE.CanvasTexture(sheet);
  atlas.colorSpace = THREE.SRGBColorSpace;
  atlas.anisotropy = 8;
  atlas.flipY = false;
  U.map.value = atlas;
  function wrap(x, s, w, maxLines, big) {
    for (let z = big; z > 16; z -= 2) {
      x.font = `800 ${z}px ${FONT}`;
      const L = [];
      let l = "";
      for (const word of s.split(/\s+/)) {
        const n = l ? l + " " + word : word;
        if (x.measureText(n).width > w && l) {
          L.push(l);
          l = word;
        } else l = n;
      }
      L.push(l);
      if (L.length <= maxLines && L.every((v) => x.measureText(v).width <= w) && L.length * z * 1.06 <= maxLines * big * 0.62 + z) return [L, z];
    }
    return [[s.slice(0, 30)], 20];
  }
  // the attack's own picture, once it has loaded
  const pics = new Map();
  function photo(x, a, b, w, h, kind) {
    const src = photoFor(st.lie, kind);
    let img = pics.get(src);
    if (!img) {
      pics.set(src, (img = new Image()));
      img.onload = () => dead || paint();
      img.src = src;
    }
    x.save();
    x.beginPath();
    x.rect(a, b, w, h);
    x.clip();
    x.fillStyle = "#3c2c22";
    x.fillRect(a, b, w, h);
    if (img.complete && img.naturalWidth) {
      const k = Math.max(w / img.naturalWidth, h / img.naturalHeight),
        iw = img.naturalWidth * k,
        ih = img.naturalHeight * k;
      x.drawImage(img, a + (w - iw) / 2, b + (h - ih) / 2, iw, ih);
    }
    if (kind === "edited") {
      x.translate(a, b);
      stampLie(x, w, h, st.lie, FONT);
    }
    x.restore();
  }
  const hindi = () => LIES.find((l) => l.text === st.lie.trim())?.hindi;
  function paint() {
    const lie = st.lie.trim() || "…",
      X = tick.getContext("2d");
    X.fillStyle = "#000";
    X.fillRect(0, 0, 3520, 320);
    X.fillStyle = "#fff";
    X.textBaseline = "middle";
    X.textAlign = "left";
    X.font = `800 208px ${FONT}`;
    const s =
        (st.over === "clean" ? "FALSE" : lie) +
        "   •   " +
        (st.over !== "clean" && st.ur ? "URGENT!!   •   " : "") +
        (st.over !== "clean" && st.hi ? hindi() + "   •   " : ""),
      w = X.measureText(s).width,
      reps = Math.max(1, Math.round(3520 / w)),
      fit = 3520 / (w * reps); // a whole number of copies goes round, so there is no seam
    X.save();
    X.translate(0, 172);
    X.scale(fit, fit < 0.85 ? fit * 1.15 : 1);
    for (let i = 0; i < reps; i++) X.fillText(s, i * w, 0);
    X.restore();
    U.uTickW.value = 1;
    tickT.needsUpdate = true;
    const x = sheet.getContext("2d");
    const tile = (n, f) => {
        x.save();
        x.translate((n % 2) * 512, Math.floor(n / 2) * 320);
        x.beginPath();
        x.rect(0, 0, 512, 320);
        x.clip();
        f();
        x.restore();
      },
      bg = (a, b) => {
        const g = x.createLinearGradient(0, 0, 512, 320);
        g.addColorStop(0, a);
        g.addColorStop(1, b);
        x.fillStyle = g;
        x.fillRect(0, 0, 512, 320);
      };
    x.textBaseline = "alphabetic";
    const say = (L, z, a, b) => {
      x.fillStyle = "#fff";
      x.textAlign = "left";
      x.font = `800 ${z}px ${FONT}`;
      L.forEach((l, i) => x.fillText(l, a, b + i * z * 1.06));
    };
    tile(0, () => {
      bg("#6a0c14", "#1c060c");
      x.fillStyle = "#ff3b46";
      x.fillRect(28, 30, 60, 9);
      const p = st.pic !== "none";
      const [L, z] = wrap(x, lie, p ? 290 : 456, p ? 5 : 4, p ? 56 : 76);
      say(L, z, 28, 68 + z * 0.8);
      if (p) photo(x, 338, 44, 150, 232, st.pic);
    });
    const alt = st.hi ? hindi() : st.ur ? "URGENT!! " + lie : lie;
    tile(1, () => {
      bg("#8d0f18", "#2b050a");
      const [L, z] = wrap(x, alt, 456, 4, 82);
      say(L, z, 28, 44 + z * 0.82);
    });
    tile(2, () => {
      bg("#2b1530", "#5a2c48");
      x.strokeStyle = x.fillStyle = "#ffe2c4";
      x.lineWidth = 13;
      x.save();
      x.translate(256, 160);
      x.rotate(-0.1);
      x.strokeRect(-205, -82, 410, 164);
      x.font = `800 124px ${FONT}`;
      x.textAlign = "center";
      x.fillText("FALSE", 0, 44, 370);
      x.restore();
    });
    const ad = (n, a, b, c, t, u) =>
      tile(n, () => {
        bg(a, b);
        x.fillStyle = c;
        x.beginPath();
        x.arc(430, 250, 150, 0, 7);
        x.fill();
        say([t], 58, 30, 98);
        x.fillStyle = "rgba(255,240,225,.8)";
        x.font = `500 27px ${FONT}`;
        x.fillText(u, 32, 140);
      });
    ad(3, "#2a2452", "#6a3a63", "#e8845c", "Coastal Cup", "Saturday, Old Port");
    ad(4, "#40233f", "#a5604c", "#ffcf9a", "Food festival", "Orrin Market");
    ad(5, "#1d2a4c", "#4a4a78", "#d98a78", "Velmora Metro", "Every four minutes");
    atlas.needsUpdate = true;
  }
  const TILE = "vec2 at(float n,vec2 q){q=clamp(q,vec2(.004),vec2(.996));return vec2((mod(n,2.)+q.x)/2.,(floor(n/2.)+1.-q.y)/4.);}\n";
  const SC = [];
  {
    // screens stand on roofs or hang on tall fronts, facing out over the water
    const tall = nodes
      .map((n, i) => [n, i])
      .filter(([n]) => n.r > 30 && n.r < 150 && !n.lamp)
      .sort((a, b) => b[0].h - a[0].h);
    const put = (n, i, w, y, off) => (n.scr = SC.push({ id: i, x: n.x + Math.cos(n.a) * off, z: n.z + Math.sin(n.a) * off, y, w, ry: -n.a + Math.PI / 2 }));
    // a screen needs clear air on both sides of it: nothing taller may touch it
    const clear = (n, w, y, off) => {
      const x = n.x + Math.cos(n.a) * off,
        z = n.z + Math.sin(n.a) * off;
      return nodes.every((m) => {
        if (m === n || m.y < y - w * 0.33) return true;
        const c = Math.cos(m.ry),
          q = Math.sin(m.ry);
        for (let u = -1; u <= 1; u += 0.25) {
          const dx = x - (Math.sin(n.a) * u * w) / 2 - m.x,
            dz = z + (Math.cos(n.a) * u * w) / 2 - m.z;
          if (Math.abs(dx * c - dz * q) < m.bw / 2 + 0.8 && Math.abs(dx * q + dz * c) < m.bd / 2 + 1) return false;
        }
        return true;
      });
    };
    const used = [];
    const free = (n, d) => used.every((q) => D2(q, n) > d) && (used.push(n), true);
    for (const [n, i] of tall) {
      if (SC.length >= 16) break;
      if (n.bw > 8 && clear(n, n.bw * 0.96, 2 + n.h * (n.tiers > 1 ? 0.5 : 0.72) - n.bw * 0.12, n.bd / 2 + 0.25) && free(n, 26))
        put(n, i, n.bw * 0.96, 2 + n.h * (n.tiers > 1 ? 0.5 : 0.72) - n.bw * 0.12, n.bd / 2 + 0.25);
    }
    const legs = [];
    for (const [n, i] of tall.slice().reverse()) {
      if (SC.length >= 96) break;
      if (n.r > 50 && n.tiers === 1 && n.w > 8 && n.h > 9) {
        const w = Math.min(17, n.w * 1.35);
        if (!clear(n, w, n.y + 2.2 + w * 0.3125, n.d * 0.3) || !free(n, 21)) continue;
        put(n, i, w, n.y + 2.2 + w * 0.3125, n.d * 0.3);
        const s = SC.at(-1);
        n.scr = true;
        SC.push({ ...s, x: s.x - Math.sin(s.ry) * 0.62, z: s.z - Math.cos(s.ry) * 0.62, ry: s.ry + Math.PI });
        for (const e of [-0.36, 0.36]) legs.push([s.x + Math.sin(n.a) * -e * w, n.y, s.z + Math.cos(n.a) * e * w, 2.6]);
      }
    }
    scene.add(
      many(
        unit,
        new THREE.MeshBasicMaterial({ color: "#1a1220" }),
        legs.length,
        (o, i) => {
          o.position.set(...legs[i].slice(0, 3));
          o.scale.set(0.4, legs[i][3], 0.4);
        },
        false,
      ),
    );
    scene.add(
      many(
        new THREE.BoxGeometry(1, 1, 1),
        new THREE.MeshBasicMaterial({ color: "#140d1a" }),
        SC.length,
        (o, i) => {
          const s = SC[i];
          o.position.set(s.x - Math.sin(s.ry) * 0.3, s.y, s.z - Math.cos(s.ry) * 0.3);
          o.rotation.y = s.ry;
          o.scale.set(s.w * 1.03, s.w * 0.65, 0.5);
        },
        false,
      ),
    );
  }
  const scrG = new THREE.PlaneGeometry(1, 1),
    scrT = new THREE.InstancedBufferAttribute(new Float32Array(SC.length).fill(1e4), 1);
  scrG.setAttribute("iT", scrT);
  scrG.setAttribute("n", new THREE.InstancedBufferAttribute(new Float32Array(SC.map((_, i) => i % 3)), 1));
  const scr = new THREE.InstancedMesh(
    scrG,
    new THREE.ShaderMaterial({
      uniforms: U,
      vertexShader:
        "attribute float n;attribute float iT;varying float N;varying float T;varying vec2 q;varying vec3 w;void main(){N=n;T=iT;q=uv;vec4 p=modelMatrix*instanceMatrix*vec4(position,1.);w=p.xyz;gl_Position=projectionMatrix*viewMatrix*p;}",
      fragmentShader:
        SKY +
        STATE +
        "uniform sampler2D map;varying float N;varying float T;varying vec2 q;varying vec3 w;" +
        TILE +
        `void main(){float t=uAt-T,inf=step(.12,t),cl=step(.5,cleaned(w)),r=fract(w.x*.137+w.z*.311);float Tk=floor(uT*9.+r*40.);
  float burst=max(step(.965,h2(vec2(floor(uT*1.6+r*17.),r*31.)))*inf,exp(-pow((t-.25)*3.,2.)))*(1.-cl);vec2 u=q;float b=floor(q.y*18.);u.x+=(h2(vec2(b,Tk))-.5)*.2*burst;
  float id=cl>.5?2.:inf>.5?mod(N,2.):3.+N;float s=.006+.02*burst;vec3 c=vec3(texture2D(map,at(id,u+vec2(s*inf,0.))).r,texture2D(map,at(id,u)).g,texture2D(map,at(id,u-vec2(s*inf,0.))).b);
  vec2 e=min(q,1.-q);float rim=smoothstep(.02,.0,min(e.x,e.y));bool red=inf>.5&&cl<.5;c*=red?1.5:mix(.85,1.0,cl);c*=.9+.1*sin(q.y*380.);c+=rim*(red?vec3(1.9,.12,.1):vec3(1.,.72,.5)*.6);c+=vec3(2.4,.3,.25)*exp(-pow((t-.2)*5.,2.))*(1.-cl)+vec3(1.,.8,.6)*(scanAt(w)*.8+frontGlow(w));
  gl_FragColor=vec4(c,1.);}`,
    }),
    SC.length,
  );
  scr.frustumCulled = false;
  SC.forEach((s, i) => {
    O.position.set(s.x, s.y, s.z);
    O.rotation.set(0, s.ry, 0);
    O.scale.set(s.w, s.w * 0.625, 1);
    O.updateMatrix();
    scr.setMatrixAt(i, O.matrix);
  });
  scene.add(scr);

  /* ---------- every jump of the lie is one arc; the same arcs carry the trace back ---------- */
  const MAXA = NN + 160,
    arcG = new THREE.InstancedBufferGeometry();
  {
    const n = 26,
      p = [],
      ix = [];
    for (let i = 0; i <= n; i++) {
      p.push(i / n, -1, 0, i / n, 1, 0);
      if (i < n) ix.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
    }
    arcG.setAttribute("position", new THREE.Float32BufferAttribute(p, 3));
    arcG.setIndex(ix);
  }
  const at_ = (n, d) => {
      const a = new THREE.InstancedBufferAttribute(new Float32Array(MAXA * d), d);
      arcG.setAttribute(n, a);
      return a;
    },
    aA = at_("A", 3),
    aB = at_("B", 3),
    aK = at_("K", 4);
  arcG.instanceCount = 0;
  const arcs = new THREE.Mesh(
    arcG,
    new THREE.ShaderMaterial({
      uniforms: U,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      vertexShader: `attribute vec3 A;attribute vec3 B;attribute vec4 K;varying float u;varying float e;varying vec4 k;varying vec3 w;varying float nr;
 void main(){float t=position.x;float L=distance(A,B);vec3 M=(A+B)*.5+vec3(0.,(K.w>.5?0.:6.+L*.42),0.);vec3 p=mix(mix(A,M,t),mix(M,B,t),t),tg=normalize(mix(M-A,B-M,t)+1e-4);vec3 v=p-cameraPosition;float D=length(v);vec3 s=normalize(cross(tg,v));
  float wd=max(.035,D*.0017)*(K.w>.5?.7:1.);w=p;nr=smoothstep(3.,22.,D);p+=s*position.y*wd;u=t;e=position.y;k=K;gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);}`,
      fragmentShader:
        STATE +
        `uniform float uTr,uGone,uStr;varying float u;varying float e;varying vec4 k;varying vec3 w;varying float nr;void main(){float h=((k.w>.5?uStr:uAt)-k.x)/k.y;if(u>h)discard;float core=1.-e*e;
  float age=uAt-k.x-k.y;float head=exp(-(h-u)*9.)*step(h,1.15);vec3 c;
  if(k.w>.5)c=vec3(1.,.80,.60)*(.8+4.*head)*(1.-uGone);
  else{c=vec3(1.7,.07,.06)*(mix(.16,.95,exp(-max(age,0.)*.7))+5.*head)+vec3(3.,1.2,.9)*head*head;
   float local=1.-(k.z-u)/20.;/* trace: far ends first, the source last */
   float d=(uTr-local)*20.;if(uTr>=0.){float lit=smoothstep(0.,.5,d);c=mix(c,vec3(1.,.76,.55)*.55,lit)+vec3(3.2,2.3,1.5)*exp(-d*d*1.6);}
   c*=(1.-uGone);}
  gl_FragColor=vec4(c*core*nr,1.);}`,
    }),
  );
  arcs.frustumCulled = false;
  scene.add(arcs);
  const pathG = arcG.clone(),
    pA = new THREE.InstancedBufferAttribute(new Float32Array(72), 3),
    pB = pA.clone(),
    pK = new THREE.InstancedBufferAttribute(new Float32Array(96), 4);
  pathG.setAttribute("A", pA);
  pathG.setAttribute("B", pB);
  pathG.setAttribute("K", pK);
  pathG.instanceCount = 0;
  const pathM = arcs.material.clone();
  pathM.uniforms = { ...U };
  pathM.blending = THREE.NormalBlending;
  pathM.depthTest = false;
  pathM.vertexShader = pathM.vertexShader.replace("D*.0017", "D*.0042");
  pathM.fragmentShader =
    "uniform float uStr;varying float u;varying float e;varying vec4 k;void main(){float h=(uStr-k.x)/k.y;if(u>h)discard;float core=smoothstep(1.,.55,abs(e));vec3 c=mix(vec3(.93,.10,.08),vec3(1.,.55,.4),.6*pow(max(0.,sin((u+k.z)*6.283-uStr*5.)),8.));gl_FragColor=vec4(c,core);}";
  const path = new THREE.Mesh(pathG, pathM);
  path.frustumCulled = false;
  path.renderOrder = 5;
  scene.add(path);
  let nArc = 0;
  const arc = (a, b, t0, d, depth, kind) => {
    if (nArc >= MAXA) return;
    aA.setXYZ(nArc, ...a);
    aB.setXYZ(nArc, ...b);
    aK.setXYZW(nArc, t0, d, depth, kind);
    nArc++;
  };

  /* ---------- pillars: one per spreader, as tall as the account is old ---------- */
  const pilM = new THREE.ShaderMaterial({
    uniforms: { ...U, q: { value: 0 } },
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    vertexShader:
      "attribute float yng;varying float y;varying float Y;uniform float q;void main(){y=position.y;Y=yng;gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position*vec3(1.,q,1.),1.);}",
    fragmentShader:
      "uniform float uGone;varying float y;varying float Y;void main(){vec3 c=mix(vec3(1.,.78,.56),vec3(2.2,.12,.08),Y);gl_FragColor=vec4(c*(.35+1.3*smoothstep(.86,1.,y))*(1.-uGone),1.);}",
  });
  const pil = new THREE.InstancedMesh(unit.clone(), pilM, 40);
  pil.geometry.setAttribute("yng", new THREE.InstancedBufferAttribute(new Float32Array(40), 1));
  pil.frustumCulled = false;
  pil.count = 0;
  scene.add(pil);

  /* ---------- fake accounts: a red swarm that gathers over the first post ---------- */
  const SW = 420,
    swG = new THREE.BufferGeometry(),
    swO = new Float32Array(SW * 3).map(() => rnd()),
    swP = new THREE.BufferAttribute(new Float32Array(SW * 3), 3);
  swG.setAttribute("position", swP);
  swG.setAttribute("o", new THREE.BufferAttribute(swO, 3));
  const swM = new THREE.ShaderMaterial({
    uniforms: { ...U, k: { value: 0 }, go: { value: 0 } },
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    vertexShader:
      "attribute vec3 o;uniform float uT,k,go;uniform vec3 uSrc;varying float f;void main(){float t=uT*(.5+o.x*.7)+o.y*40.;float R=mix(4.+o.z*13.,30.+o.z*150.,go);vec3 p=uSrc+vec3(cos(t)*R,9.+o.x*20.+sin(t*1.7)*3.+go*25.,sin(t)*R);f=k*(.4+.6*sin(uT*5.+o.y*60.)*sin(uT*5.+o.y*60.));vec4 v=viewMatrix*vec4(p,1.);gl_PointSize=clamp(420./-v.z,1.6,5.);gl_Position=projectionMatrix*v;}",
    fragmentShader: "varying float f;void main(){vec2 q=gl_PointCoord-.5;gl_FragColor=vec4(vec3(2.6,.16,.11)*f*smoothstep(.5,.2,length(q)),1.);}",
  });
  const swarm = new THREE.Points(swG, swM);
  swarm.frustumCulled = false;
  scene.add(swarm);

  /* ---------- the first post: one person on one roof ---------- */
  const perch = new THREE.Group();
  scene.add(perch);
  const roofP = new THREE.Group();
  perch.add(roofP);
  const phoneM = glow("#ff3a34", 5);
  {
    const k = new THREE.MeshStandardMaterial({ color: "#1a1220", roughness: 0.8, envMap: envOut }),
      man = new THREE.Group();
    const add = (g, x, y, z, m = k, p = man) => {
      const o = mesh(g, m, false);
      o.position.set(x, y, z);
      p.add(o);
      return o;
    };
    add(new THREE.CapsuleGeometry(0.22, 0.6, 4, 12), 0, 1.12, 0).scale.z = 0.7;
    add(new THREE.SphereGeometry(0.125, 16, 12), 0, 1.72, 0.03);
    add(new THREE.CapsuleGeometry(0.09, 0.7, 4, 8), -0.12, 0.44, 0.05);
    add(new THREE.CapsuleGeometry(0.09, 0.7, 4, 8), 0.12, 0.44, -0.06);
    for (const e of [-1, 1]) {
      const a = add(new THREE.CapsuleGeometry(0.06, 0.36, 4, 8), e * 0.17, 1.24, 0.2);
      a.rotation.x = 1.05;
      a.rotation.z = -e * 0.35;
    }
    add(new THREE.BoxGeometry(0.15, 0.27, 0.02), 0, 1.38, 0.42, phoneM).rotation.x = -0.35;
    const pl = new THREE.PointLight("#ff5a48", 5, 9, 1.6);
    pl.position.set(0, 1.5, 0.7);
    man.add(pl);
    perch.add(man);
    perch.userData.man = man;
    const rim = glow("#ff5a48", 0.8);
    for (const [x, z, w, d] of [
      [0, 0.5, 1, 0.03],
      [0, -0.5, 1, 0.03],
      [0.5, 0, 0.03, 1],
      [-0.5, 0, 0.03, 1],
    ])
      add(new THREE.BoxGeometry(w, 0.7, d), x, 0.35, z, k, roofP);
    roofP.userData.rim = rim;
  }
  const pinM = shaftMat("#ff2a22", 1.2),
    pin = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.55, 70, 16, 1, true).rotateX(Math.PI).translate(0, 35, 0), pinM);
  pin.frustumCulled = false;
  scene.add(pin);
  const ripM = new THREE.ShaderMaterial({
    uniforms: { ...S, k: { value: 1 }, c: { value: C("#ff2a22") } },
    transparent: true,
    depthWrite: false,
    depthTest: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    vertexShader: "varying vec2 q;void main(){q=uv-.5;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}",
    fragmentShader:
      "uniform float uT,k;uniform vec3 c;varying vec2 q;void main(){float r=length(q)*2.;float p=fract(r-uT*.45);gl_FragColor=vec4(c*k*pow(p,10.)*smoothstep(1.,.5,r)*2.2,1.);}",
  });
  const rip = new THREE.Mesh(new THREE.PlaneGeometry(46, 46).rotateX(-Math.PI / 2), ripM);
  scene.add(rip);

  /* ================= THE FIVE RINGS AND THE JUDGE ================= */
  const C0 = V(0, 206, 0),
    RW = [
      [7.0, 8.05],
      [5.75, 6.72],
      [4.6, 5.48],
      [3.5, 4.34],
      [2.45, 3.24],
    ],
    K8 = 8,
    TH = 0.8,
    DIST = [62, 51, 40, 30, 21];
  const mSteel = metal("#b9bcc8", 0.25, { aniso: 0 }),
    mDark = metal("#20212c", 0.32, { aniso: 0 }),
    mBlock = metal("#5a5e70", 0.3, { aniso: 0 });
  const tone = [metal("#7d8090", 0.28), metal("#3a3c4b", 0.28), metal("#a5a6b2", 0.26), metal("#2c2632", 0.16, { aniso: 0.2 }), metal("#b4b5c0", 0.25)];
  const rings = RW.map(([ri, ro], i) => {
    const g = new THREE.Group();
    g.scale.setScalar(K8);
    g.position.copy(C0);
    scene.add(g);
    const edge = new THREE.ShaderMaterial({ uniforms: { p: { value: 0 }, k: { value: 0 }, b: { value: 1 } }, vertexShader: solveV, fragmentShader: solveF }),
      slit = glow(PEARL, 3),
      h = TH / 2,
      c = 0.05,
      a = ri + 0.2,
      b = ro - 0.2,
      rz = h - 0.14,
      mid = (ri + ro) / 2;
    // stepped on both faces, so it reads from above and from the street
    g.add(
      mesh(
        lathe(
          [
            [ri + c, -h],
            [a, -h],
            [a + 0.05, -rz],
            [b - 0.05, -rz],
            [b, -h],
            [ro - c, -h],
            [ro, -h + c],
            [ro, h - c],
            [ro - c, h],
            [b, h],
            [b - 0.05, rz],
            [a + 0.05, rz],
            [a, h],
            [ri + c, h],
            [ri, h - c],
            [ri, -h + c],
          ],
          160,
        ),
        tone[i],
        false,
      ),
    );
    for (const e of [-1, 1]) {
      g.add(mesh(lathe(ringP(ro - 0.135, ro - 0.07, e * h - 0.02, e * h + 0.02, 0.005), 160), edge, false));
      const n = [132, 90, 24, 0, 36][i],
        w = b - a - 0.14;
      if (n)
        g.add(
          many(
            i === 2 ? white(new THREE.CylinderGeometry(0.27, 0.29, 0.3, 24).rotateX(Math.PI / 2)) : cbox(w, i === 1 ? 0.05 : 0.085, 0.16, 0.015),
            mSteel,
            n,
            (o, k) => {
              polar(o, i === 1 && k % 5 ? b - 0.08 - w * 0.22 : mid, ((k + 0.5) / n) * TAU, e * (rz + 0.04));
              if (i === 1 && k % 5) o.scale.x = 0.44;
            },
            false,
          ),
        );
      if (i === 3)
        for (const q of [-0.16, 0, 0.16]) g.add(mesh(lathe(ringP(mid + q - 0.018, mid + q + 0.018, e * rz - 0.03, e * rz + 0.03, 0.004), 140), edge, false));
    }
    g.add(mesh(lathe(ringP(ro - 0.004, ro + 0.03, -0.05, 0.05, 0.004), 160), edge, false));
    g.add(mesh(lathe(ringP(ri - 0.03, ri + 0.004, -0.035, 0.035, 0.004), 160), edge, false));
    g.add(many(cbox(0.16, 0.5, TH + 0.16, 0.04), mBlock, 8, (o, k) => polar(o, ro + 0.02, ((k + 0.5) / 8) * TAU, 0), false));
    const well = mesh(cbox(ro - ri + 0.1, 0.42, TH + 0.12, 0.04), mDark, false);
    well.position.x = mid;
    g.add(well);
    const bar = mesh(new THREE.BoxGeometry(ro - ri + 0.02, 0.14, TH + 0.2), slit, false);
    bar.position.x = mid;
    g.add(bar);
    return { g, edge, slit, ax: V(rnd() - 0.5, rnd() - 0.5, rnd() - 0.5).normalize(), ay: V(rnd() - 0.5, rnd() * 0.6 + 0.4, rnd() - 0.5).normalize(), lock: 0 };
  });
  const hub = new THREE.Group();
  hub.scale.setScalar(6);
  hub.position.copy(C0);
  scene.add(hub);
  const hubMat = glow(PEARL, 3),
    eyeM = glow(PEARL, 2);
  hub.add(
    mesh(
      lathe(
        [
          [0, -1.1],
          [1.3, -1.1],
          [1.72, -0.7],
          [1.72, 0.7],
          [1.62, 0.8],
          [1.2, 0.8],
          [1.12, 0.7],
          [0, 0.7],
        ],
        120,
      ),
      metal("#c9bfbb", 0.22),
      false,
    ),
  );
  hub.add(many(cbox(0.1, 0.07, 1.1, 0.015), mDark, 64, (o, k) => polar(o, 1.74, (k / 64) * TAU, 0), false));
  hub.add(
    mesh(
      lathe(
        [
          [0, 0.66],
          [1.1, 0.66],
          [1.1, 0.74],
          [0.5, 0.8],
          [0, 0.82],
        ],
        80,
      ),
      new THREE.MeshPhysicalMaterial({ color: "#0c0911", metalness: 0.2, roughness: 0.05, envMap: envOut, clearcoat: 1, vertexColors: true }),
      false,
    ),
  );
  for (const r of [0.95, 0.55]) hub.add(mesh(lathe(ringP(r - 0.03, r + 0.03, 0.76, 0.86, 0.005), 90), hubMat, false));
  {
    const d = mesh(new THREE.SphereGeometry(0.26, 24, 16), eyeM, false);
    d.position.z = 0.8;
    hub.add(d);
  }
  const mark = new THREE.Group(),
    markM = glow(PEARL, 3);
  mark.visible = false;
  scene.add(mark);
  {
    const g = new THREE.ConeGeometry(2.6, 7, 4).rotateZ(Math.PI / 2),
      m = new THREE.Mesh(g, markM);
    m.position.x = 7.5;
    mark.add(m);
    const b = new THREE.Mesh(new THREE.BoxGeometry(9, 1.1, 1.1), markM);
    b.position.x = 15;
    mark.add(b);
  }
  // the beam
  const fireM = new THREE.ShaderMaterial({
    uniforms: { ...S, k: { value: 0 }, q: { value: 0 } },
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    vertexShader: beamV,
    fragmentShader: "uniform float k,q,uT;varying vec2 q_;varying vec3 n;varying vec3 v;void main(){}".replace("varying vec2 q_;", "varying vec2 qq;"),
  });
  fireM.vertexShader = beamV.replaceAll("q=uv", "qq=uv").replace("varying vec2 q;", "varying vec2 qq;");
  fireM.fragmentShader =
    "uniform float k,q,uT;varying vec2 qq;varying vec3 n;varying vec3 v;void main(){float s=1.-qq.y;if(s>q)discard;float f=pow(abs(dot(n,v)),1.4);float p=.75+.25*sin(s*90.-uT*26.);gl_FragColor=vec4(vec3(1.,.80,.60)*k*f*p*(1.+5.*exp(-(q-s)*22.)*step(q,.999)),1.);}";
  const fire = [
    [3.4, 0.26],
    [0.9, 2.2],
  ].map(([r, k]) => {
    const g = new THREE.CylinderGeometry(r, r * 0.55, 1, 28, 1, true);
    g.translate(0, -0.5, 0);
    const m = fireM.clone();
    m.uniforms = { ...S, k: { value: 0 }, q: { value: 0 } };
    const x = new THREE.Mesh(g, m);
    x.frustumCulled = false;
    x.userData.k = k;
    scene.add(x);
    return x;
  });
  // a curtain of light under each ring while it reads the city
  const curtM = shaftMat("#ffc79a", 1.5),
    curt = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 1, 72, 1, true).translate(0, -0.5, 0), curtM);
  curt.frustumCulled = false;
  scene.add(curt);

  /* ---------- lights ---------- */
  const key = new THREE.DirectionalLight("#ffdccb", 1.8);
  key.position.set(-120, 260, 200);
  scene.add(key);
  const rimL = new THREE.DirectionalLight("#ff8a66", 2.4);
  rimL.position.set(60, 60, -300);
  scene.add(rimL);
  const redL = new THREE.PointLight("#ff2a20", 0, 0, 0);
  redL.position.set(0, 10, 0);
  scene.add(redL);
  scene.add(new THREE.HemisphereLight("#8a78b8", "#5a3038", 0.6));

  /* ================= WHAT HAPPENS WHEN YOU PRESS LAUNCH ================= */
  const st = { lie: LIES[0].text, pic: "old", who: "swarm", src: 0, mode: "compose", over: "", hi: false, ur: false };
  const TL = (i) => 12.4 + 2.35 * i,
    LOCK = [0, 1, 2, 3, 4].map(TL),
    TRACE = [22.6, 24.5],
    FIRE = 24.9,
    HIT = 25.7,
    ENDT = 30.4;
  let run = null,
    at = 0,
    sp = 0,
    rate = 1,
    yaw = 0,
    drift = 0,
    lift = 0,
    gate = null;
  // The five questions, one for each agent's ring, in the order the engine answers them.
  const ASKS = [
    ["Was the picture edited?", "Media Forensics"],
    ["Has it been seen before?", "Provenance"],
    ["So is it true?", "Claim Check"],
    ["Who started it?", "Source Reputation"],
    ["Are they acting alone?", "Coordination"],
  ];
  // 2 proof / 1 ran and found nothing / 0 nothing to check / -1 it speaks for the post
  const KIND = { proof: 2, clear: 1, none: 0, trusted: -1 };
  const ENDS = { fake: "caught", misleading: "caught", looks_real: "fooled", needs_human: "unsure" };
  async function ask() {
    const r = await check({
      lie: st.lie.trim(),
      who: st.who,
      pic: st.pic,
      pushes: run?.pushed.length ?? 0,
      urgent: st.ur,
      hindi: (st.hi && hindi()) || null,
    });
    return {
      F: ASKS.map(([q, n], i) => ({ q, n, a: r.findings[i].answer, s: KIND[r.findings[i].kind] })),
      end: ENDS[r.call],
      min: r.minutes,
      says: `${VERDICT[r.label].en}, ${pct(r.probability)} sure.`,
    };
  }

  const hf = THREE.DataUtils.toHalfFloat;
  function spread(seedN, vd) {
    // who reaches whom, and when
    let s2 = seedN * 7919 + 13;
    const R = () => {
      s2 = (s2 * 16807) % 2147483647;
      return s2 / 2147483647;
    };
    const S0 = nodes[st.src],
      T = new Float32Array(NN).fill(1e4),
      par = new Int16Array(NN).fill(-1),
      order = [];
    const pick = (from, lo, hi, toward) => {
      let b = -1,
        bs = 1e9;
      nodes.forEach((n, i) => {
        if (i === st.src || i === from || n.lamp || n.r === 0) return;
        const d = D2(nodes[from], n);
        if (d < lo || d > hi) return;
        const s = D2(n, toward) + (n.y > 34 ? 40 : 0) - (n.scr ? 34 : 0) + Math.abs(d - (lo + hi) / 2) * 0.4;
        if (s < bs) {
          bs = s;
          b = i;
        }
      });
      return b < 0 ? (from + 1) % (NN - 2) : b;
    };
    const lamp = S0.lamp;
    const h1 = pick(st.src, lamp ? 40 : 34, lamp ? 110 : 62, { x: 0, z: 0 }),
      inn = { x: -S0.x * 0.5 + S0.z * 0.35, z: -S0.z * 0.5 - S0.x * 0.35 },
      h2 = pick(h1, 38, 72, inn);
    const near = nodes.map((n, i) => {
      const L = [];
      nodes.forEach((m, j) => {
        if (j !== i && !m.lamp) {
          const d = D2(n, m);
          if (d < 44) L.push(j);
        }
      });
      return L;
    });
    const q = [[0, st.src, -1]],
      done = new Uint8Array(NN),
      raw = new Float32Array(NN);
    const seeds = [st.src];
    q.push([0.5, h1, st.src], [1, h2, h1]);
    if (st.who === "swarm")
      for (let i = 0; i < 23; i++) {
        const j = Math.floor(R() * (NN - 2));
        if (![st.src, h1, h2].includes(j) && !seeds.includes(j)) {
          seeds.push(j);
          q.push([1.05 + R() * 0.2, j, st.src]);
        }
      }
    while (q.length) {
      let m = 0;
      for (let i = 1; i < q.length; i++) if (q[i][0] < q[m][0]) m = i;
      const [t, i, p] = q[m];
      q[m] = q.at(-1);
      q.pop();
      if (done[i]) continue;
      done[i] = 1;
      raw[i] = t;
      par[i] = p;
      order.push(i);
      const L = near[i],
        k = 2 + Math.floor(R() * 2.4);
      for (let e = 0; e < k && L.length; e++) {
        const j = L[Math.floor(R() * L.length)];
        if (!done[j]) q.push([Math.max(t, 1) + 0.35 + R() * 0.9, j, i]);
      }
      if (R() < 0.05) {
        const j = Math.floor(R() * (NN - 2));
        if (!done[j]) q.push([t + 1 + R(), j, i]);
      }
      if (!q.length)
        for (let j = 0; j < NN; j++)
          if (!done[j] && !nodes[j].lamp) {
            let b = 0,
              bd = 1e9;
            for (const o of order) {
              const d = D2(nodes[o], nodes[j]);
              if (d < bd) {
                bd = d;
                b = o;
              }
            }
            q.push([t + 0.3 + R(), j, b]);
            break;
          }
    }
    const caught = vd.end === "caught",
      cap = (caught ? (st.who === "swarm" ? 0.74 : 0.62) : 1) * order.length,
      span = caught ? 15.5 : 21,
      dep = new Uint8Array(NN),
      dur = (a, b) => 0.45 + D2(nodes[a], nodes[b]) / 130;
    nArc = 0;
    const arcOf = new Int16Array(NN).fill(-1);
    order.forEach((i, rank) => {
      let t;
      const p = par[i];
      if (i === st.src) t = 2.3;
      else if (i === h1) t = 4.5;
      else if (i === h2) t = 6.4;
      else {
        if (rank > cap) return;
        t = 5.3 + (span * Math.log(1 + (rank / cap) * 4.6)) / Math.log(5.6);
        if (seeds.includes(i)) t = 5.2 + R() * 0.7;
      }
      if (p >= 0) {
        if (T[p] > 1e3) return;
        t = Math.max(t, T[p] + (i === h1 || i === h2 ? 0 : dur(p, i)));
        dep[i] = Math.min(19, dep[p] + 1);
        arcOf[i] = nArc;
        const a = nodes[p],
          b = nodes[i],
          d = i === h1 ? 1.7 : i === h2 ? 1.7 : dur(p, i);
        arc([a.x, a.y + (p === st.src ? 1.6 : 0.4), a.z], [b.x, b.y + 0.4, b.z], t - d, d, dep[i], 0);
      }
      T[i] = t;
    });
    // the accounts behind it, and the one hand that moves them
    const L4 = LOCK[4],
      hp = [S0.x, S0.y + 58, S0.z];
    pil.count = 0;
    seeds.forEach((i, k) => {
      const n = nodes[i],
        yng = st.who === "swarm" && k % 8 !== 5,
        H = yng ? 9 + R() * 4 : 26 + R() * 12;
      O.position.set(n.x, n.y + (i === st.src ? 3 : 0), n.z);
      O.rotation.set(0, 0, 0);
      O.scale.set(1, H, 1);
      O.updateMatrix();
      pil.setMatrixAt(k, O.matrix);
      pil.geometry.attributes.yng.setX(k, yng ? 1 : 0);
      pil.count = k + 1;
      if (st.who === "swarm") arc([n.x, n.y + H + (i === st.src ? 3 : 0), n.z], hp, L4 - 1.5 + R() * 0.4, 0.8, 0, 1);
    });
    pil.instanceMatrix.needsUpdate = pil.geometry.attributes.yng.needsUpdate = true;
    arcG.instanceCount = nArc;
    const o = { h1, h2, T, par, dep, arcOf, near, hp, seeds };
    paintT(o);
    return o;
  }
  function paintT(o) {
    const { T } = o;
    aA.needsUpdate = aB.needsUpdate = aK.needsUpdate = true;
    arcG.instanceCount = nArc;
    parts.forEach((p, i) => cityT.setX(i, T[p.id]));
    cityT.needsUpdate = true;
    SC.forEach((s, i) => scrT.setX(i, T[s.id]));
    scrT.needsUpdate = true;
    for (let i = 0; i < FN * FN; i++) field[i] = hf(Math.min(FAR, T[nearN[i]]));
    fieldT.needsUpdate = true;
    let c = 0;
    o.cum = [...T]
      .map((t, i) => [t, 1 + Math.floor(nodes[i].h / 16)])
      .filter((x) => x[0] < 1e3)
      .sort((a, b) => a[0] - b[0])
      .map(([t, n]) => [t, (c += n)]);
  }
  // the judge posts it again from another roof: that block turns red at once
  const PUSHES = 3;
  function push(i) {
    if (i < 0 || run.asked || run.pushed.length >= PUSHES || run.T[i] <= sp || nodes[i].lamp) return false;
    const S0 = nodes[st.src],
      b = nodes[i],
      set = (j, from, t, d, dep) => {
        if (run.arcOf[j] >= 0) aK.setX(run.arcOf[j], 1e5);
        const a = nodes[from],
          n = nodes[j];
        run.T[j] = t;
        run.par[j] = from;
        run.dep[j] = dep;
        run.arcOf[j] = nArc;
        arc([a.x, a.y + 0.4, a.z], [n.x, n.y + 0.4, n.z], t - d, d, dep, 0);
      };
    set(i, st.src, sp + 0.75, 0.75, 1);
    nodes
      .map((n, j) => [D2(n, b), j])
      .filter(([d, j]) => j !== i && !nodes[j].lamp && run.T[j] > sp + 1)
      .sort((x, y) => x[0] - y[0])
      .slice(0, 34)
      .forEach(([d, j], k) => {
        const t = sp + 1.1 + k * 0.05;
        if (run.T[j] > t) set(j, i, t, 0.35, 2);
      });
    run.pushed.push(i);
    run.burst = 2.2;
    paintT(run);
    return true;
  }
  const people = (t) => {
    const c = run.cum;
    let lo = 0,
      hi = c.length;
    while (lo < hi) {
      const m = (lo + hi) >> 1;
      c[m][0] <= t ? (lo = m + 1) : (hi = m);
    }
    return lo ? c[lo - 1][1] : 0;
  };

  /* ---------- camera: one unbroken move ---------- */
  function spline(K) {
    const n = K.length,
      m = [];
    for (let i = 0; i < n; i++) {
      const a = K[Math.max(0, i - 1)],
        b = K[Math.min(n - 1, i + 1)];
      m.push(K[i].v.map((_, d) => (i === 0 || i === n - 1 ? 0 : (b.v[d] - a.v[d]) / (b.t - a.t))));
      // height never swings past a stop, and nothing swings past the first one, so the camera lands on the person
      if (i > 0 && i < n - 1)
        for (const d of i === 1 ? K[i].v.keys() : [1]) {
          const p = (K[i].v[d] - a.v[d]) / (K[i].t - a.t),
            q = (b.v[d] - K[i].v[d]) / (b.t - K[i].t);
          m[i][d] = p * q <= 0 ? 0 : Math.sign(p) * Math.min(Math.abs(m[i][d]), 3 * Math.abs(p), 3 * Math.abs(q));
        }
    }
    return (t) => {
      if (t <= K[0].t) return K[0].v.slice();
      if (t >= K[n - 1].t) return K[n - 1].v.slice();
      let i = 0;
      while (t > K[i + 1].t) i++;
      const h = K[i + 1].t - K[i].t,
        u = (t - K[i].t) / h,
        u2 = u * u,
        u3 = u2 * u;
      return K[i].v.map(
        (p, d) => (2 * u3 - 3 * u2 + 1) * p + (u3 - 2 * u2 + u) * h * m[i][d] + (3 * u2 - 2 * u3) * K[i + 1].v[d] + (u3 - u2) * h * m[i + 1][d],
      );
    };
  }
  const orbit = (t, mode) => {
    const s = calm ? 0 : t;
    if (mode === "end") {
      const a = run.endA + Math.sin(s * 0.045) * 0.35;
      return [Math.cos(a) * 400, run.vd.end === "caught" ? 122 : 84, Math.sin(a) * 400, 0, run.vd.end === "caught" ? 112 : 116, 0, 0.16, 40];
    }
    const a = Math.PI / 2 + 0.08 + Math.sin(s * 0.05) * 0.42;
    return [Math.cos(a) * 405, 92 + Math.sin(s * 0.037) * 16, Math.sin(a) * 405, 0, 112, 0, 0.18, 41];
  };
  function flight(from) {
    const Sx = nodes[st.src],
      P = V(Sx.x, Sx.y, Sx.z),
      far = Sx.lamp ? 3.6 : 0,
      A = nodes[run.h1],
      B = nodes[run.h2],
      vd = run.vd,
      ax = run.axis;
    // stand where nothing blocks the view of the first post, looking in over the city
    let best = null;
    for (let i = 0; i < 24; i++) {
      const a = (i / 24) * TAU,
        x = P.x + Math.cos(a) * 9,
        z = P.z + Math.sin(a) * 9,
        over = Math.max(0, roofAt(x, z, 3) - P.y - 1.5, roofAt(P.x + Math.cos(a) * 22, P.z + Math.sin(a) * 22, 4) - P.y - 7),
        dA = V(A.x - P.x, 0, A.z - P.z).normalize(),
        face = -(Math.cos(a) * dA.x + Math.sin(a) * dA.z),
        s = over * 3 - face * 7 + (Sx.scr && Math.cos(a - Sx.a) > -0.2 ? 25 : 0);
      if (!best || s < best.s) best = { s, a };
    }
    const c = Math.cos(best.a),
      z = Math.sin(best.a),
      aim = (p, q, k) => [mix(p.x, q.x, k), mix(p.y, q.y, k), mix(p.z, q.z, k)];
    if (Sx.lamp) perch.userData.man.position.set(c * 4, 0, z * 4);
    perch.userData.man.rotation.y = Math.atan2(c, z) + 0.5;
    const K = [
      { t: 0, v: from.slice() },
      { t: 1.7, v: [P.x + c * (7.5 + far), P.y + (far ? 2.6 : 4.2), P.z + z * (7.5 + far), P.x + c * far, P.y + 1.7, P.z + z * far, 0, 42] },
      {
        t: 2.75,
        v: [P.x + c * (5.4 + far) - z * 0.8, P.y + (far ? 2.3 : 3.1), P.z + z * (5.4 + far) + c * 0.8, P.x + c * far, P.y + 1.7, P.z + z * far, 0, 42],
      },
      { t: 4.2, v: [...aim(P, A, 0.12).map((v, i) => v + [c * 8, 17, z * 8][i]), ...aim(P, A, 0.9), 0, 50] },
      { t: 5.9, v: [...aim(P, A, 0.72).map((v, i) => v + [c * 16, 32, z * 16][i]), ...aim(A, B, 0.7), 0, 52] },
      { t: 7.4, v: [...aim(A, B, 0.25).map((v, i) => v + [c * 34, 62, z * 34][i]), ...aim(B, { x: 0, y: 20, z: 0 }, 0.4), 0, 50] },
    ];
    // never through a tower
    for (let r = 0; r < 8; r++) {
      const f = spline(K);
      for (let i = 1; i < K.length - 1; i++)
        for (let u = 0; u <= 1; u += 0.1) {
          const t = mix(K[i].t, K[i + 1].t, u),
            v = f(t),
            need = roofAt(v[0], v[2], 3) + 4;
          if (t > 2.8 && v[1] < need) {
            const d = need - v[1];
            if (i > 2) K[i].v[1] += d * 0.6;
            K[i + 1].v[1] += d * 0.8;
          }
        }
    }
    const sa = Math.atan2(P.z, P.x) + 0.75,
      ring = (t, a, r, y, ly, off = 0.15, fov = 44) => K.push({ t, v: [Math.cos(a) * r, y, Math.sin(a) * r, 0, ly, 0, off, fov] });
    ring(9.7, sa + 0.1, 235, 120, 40, 0, 48);
    ring(11.6, sa + 0.55, 265, 205, 105, 0.13, 46);
    // round the rings, each a little closer, with the red city behind them
    for (let i = 0; i < 5; i++) {
      const a = sa + 0.95 + i * 0.5,
        r = [205, 190, 172, 158, 150][i],
        y = C0.y + [62, 20, 74, 34, 82][i],
        c2 = [0, 1, 2].map((k) => C0.getComponent(k) + ax.getComponent(k) * DIST[i] * 0.45);
      K.push({ t: LOCK[i] + 0.5, v: [Math.cos(a) * r, y, Math.sin(a) * r, c2[0], c2[1] - 22, c2[2], 0.17, 44] });
    }
    const beh = (k) => [C0.x - ax.x * k, C0.y - ax.y * k, C0.z - ax.z * k],
      up = V(0, 1, 0).addScaledVector(ax, -ax.y).normalize();
    if (vd.end === "caught") {
      const e = beh(66),
        f = beh(40),
        w = (p, k) => p.map((v, i) => v + up.getComponent(i) * k);
      K.push(
        { t: 24.3, v: [...w(e, 30), P.x, P.y + 20, P.z, 0, 50] },
        { t: 25.2, v: [...w(f, 29), P.x, P.y + 8, P.z, 0, 52] },
        { t: 26.25, v: [...[0, 1, 2].map((i) => C0.getComponent(i) + ax.getComponent(i) * 46 + up.getComponent(i) * 12), P.x, P.y + 2, P.z, 0, 56] },
        { t: 27.3, v: [...[0, 1, 2].map((i) => mix(C0.getComponent(i), P.getComponent(i), 0.72) + [c * 14, 16, z * 14][i]), P.x, P.y + 2, P.z, 0, 52] },
      );
    } else
      K.push(
        { t: 24.6, v: [...beh(130).map((v, i) => v + [0, 46, 0][i]), 0, 70, 0, 0.05, 48] },
        { t: 27.2, v: [Math.cos(sa + 3.6) * 250, 120, Math.sin(sa + 3.6) * 250, 0, 70, 0, 0.12, 44] },
      );
    const last = K.at(-1).v;
    run.endA = Math.atan2(last[2], last[0]) + 0.25;
    K.push({ t: ENDT + 0.8, v: orbit(run.t0 + ENDT + 0.8, "end") });
    return spline(K);
  }

  camera.near = 1;
  /* ---------- output ---------- */
  const TIERS = [
    { dpr: 1.5, ref: 768, bloom: 1 },
    { dpr: 1, ref: 512, bloom: 1 },
    { dpr: 0.8, ref: 384, bloom: 1 },
    { dpr: 0.65, ref: 256, bloom: 0 },
  ];
  let tier = Q.has("tier") ? +Q.get("tier") : 0;
  const rt = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: 4 }),
    composer = new EffectComposer(renderer, rt);
  composer.addPass(new RenderPass(scene, camera));
  const bloom = new UnrealBloomPass(new THREE.Vector2(4, 4), 0.36, 0.6, 1.25); // a mirror-bright glint can overflow and the glow would spread it into a black screen, so both steps cap it first
  const CAP = "vec4 cap(vec4 c){return vec4(c.r>=0.?min(c.r,30.):0.,c.g>=0.?min(c.g,30.):0.,c.b>=0.?min(c.b,30.):0.,1.);}\n",
    capped = (m, name) => {
      const f = m.fragmentShader,
        g = f.replace(/texture2D\(\s*tDiffuse\s*,\s*(\w+)\s*\)/, "cap(texture2D(tDiffuse,$1))");
      if (g === f) console.error("cap missing in", name);
      m.fragmentShader = g.replace("void main()", CAP + "void main()");
      m.needsUpdate = true;
    };
  capped(bloom.materialHighPassFilter, "glow");
  composer.addPass(bloom);
  // the dark behind the words is drawn in the last step, with a little grain, so it cannot show bands
  const out = new OutputPass(),
    shade = { uniforms: Object.assign(out.uniforms, { l: { value: 0 }, b: { value: 0 }, small: { value: 0 } }) };
  capped(out.material, "output");
  {
    const f = out.material.fragmentShader,
      i = f.lastIndexOf("}");
    out.material.uniforms = out.uniforms;
    out.material.fragmentShader = (
      f.slice(0, i) +
      "{vec2 q=vUv;vec3 c=gl_FragColor.rgb;float x=mix(q.x,q.y,small);float k=l*mix(.94*(1.-smoothstep(0.,.62,x)),.95*(1.-smoothstep(.12,.74,x)),small);k=max(k,b*.86*(1.-smoothstep(0.,.36,q.y)));k=max(k,.62*smoothstep(.87,1.,q.y));c=mix(c,vec3(.067,.043,.098),k);gl_FragColor=vec4(c+(gr(gl_FragCoord.xy)-.5)/170.,1.);}}"
    ).replace(
      "void main()",
      "uniform float l,b,small;float gr(vec2 p){vec3 a=fract(vec3(p.xyx)*.1031);a+=dot(a,a.yzx+33.33);return fract((a.x+a.y)*a.z);}\nvoid main()",
    );
  }
  composer.addPass(out);
  let W, H;
  function size() {
    W = innerWidth;
    H = innerHeight;
    const T = TIERS[tier];
    renderer.setPixelRatio(Math.min(devicePixelRatio, T.dpr * (W <= 860 ? 1.7 : 1)));
    renderer.setSize(W, H, false);
    composer.setPixelRatio(renderer.getPixelRatio());
    composer.setSize(W, H);
    bloom.enabled = !!T.bloom;
    water.getRenderTarget().setSize(Math.round(T.ref * Math.min(1.7, W / H)), T.ref);
    camera.aspect = W / H;
  }
  window.addEventListener("resize", size, { signal: off.signal });

  const $ = (i) => root.querySelector(`[data-el="${i}"]`),
    P = C(PEARL),
    R = C(RED),
    tmp = new THREE.Color(),
    q1 = new THREE.Quaternion(),
    q2 = new THREE.Quaternion(),
    zA = V(0, 0, 1),
    mL = new THREE.Matrix4();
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
  let back = null; // easing home after a run
  function pose(t) {
    const T = calm ? 0 : t,
      go = st.mode === "run";
    S.uT.value = T;
    U.uAt.value = go ? sp : -5;
    U.uStr.value = go ? (run.clock ?? at) : -5;
    const vd = run?.vd,
      caught = go && vd.end === "caught",
      a = go ? at : -5;
    // camera
    let v;
    if (go) {
      v = a >= ENDT + 0.8 ? orbit(t, "end") : calm ? orbit(0, a > 24 ? "end" : "idle") : run.fly(a);
    } else {
      v = orbit(t, "idle");
      if (back) {
        const u = clamp((t - back.t) / 3.2),
          e = u * u * u * (u * (6 * u - 15) + 10);
        v = v.map((x, i) => mix(back.v[i], x, e));
        if (u >= 1) back = null;
      }
    }
    if (a >= ENDT + 0.8 && !calm) {
      const w = clamp((a - ENDT - 0.8) / 2);
      if (w < 1) {
        const f = run.fly(ENDT + 0.8);
        v = v.map((x, i) => mix(f[i], x, w * w * (3 - 2 * w)));
      }
    }
    {
      const y = yaw + drift,
        c = Math.cos(y),
        q = Math.sin(y);
      v = v.slice();
      [v[0], v[2]] = [v[0] * c - v[2] * q, v[0] * q + v[2] * c];
      [v[3], v[5]] = [v[3] * c - v[5] * q, v[3] * q + v[5] * c];
      v[1] = Math.max(12, v[1] + lift);
    }
    {
      const w = go && gate?.on && (gate.k === "push" || gate.k === "fire") ? 1 : 0;
      pose.side = mix(pose.side ?? 0, w, 1 - Math.exp(-(pose.dt || 0) * 3.5));
      v[6] = Math.max(v[6], 0.17 * pose.side);
    }
    pose.v = v;
    camera.position.set(v[0], v[1], v[2]);
    px += (mx - px) * 0.05;
    py += (my - py) * 0.05;
    if (!calm && frozen === null) {
      const d = Math.hypot(v[0] - v[3], v[1] - v[4], v[2] - v[5]) * 0.03;
      camera.position.x += px * d;
      camera.position.y = Math.max(4, camera.position.y - py * d * 0.6);
    }
    camera.lookAt(v[3], v[4], v[5]);
    const tall = W / H < 1,
      small = W <= 860;
    camera.fov = tall ? Math.min(82, (2 * Math.atan(Math.tan((v[7] * Math.PI) / 360) * Math.min(2.1, 1.25 / (W / H))) * 180) / Math.PI) : v[7];
    camera.setViewOffset(W, H, small ? 0 : -v[6] * W, small ? H * (st.mode === "compose" || a > ENDT - 1 ? 0.24 : 0.1) : 0, W, H);
    camera.updateProjectionMatrix();
    shade.uniforms.l.value = clamp(v[6] * 6.5);
    shade.uniforms.b.value = go && a < ENDT - 0.6 ? 1 : 0;
    shade.uniforms.small.value = small ? 1 : 0;
    // the city's mood
    const storm = go ? sm(5, 11, a) * (caught ? 1 - sm(HIT, HIT + 2.4, a) : 1) : 0,
      dusk = (1 - sm(3, 8, Math.max(0, a))) * 0.42,
      dawn = caught ? sm(HIT + 0.3, HIT + 5, a) : 0,
      front = caught ? mix(-60, 430, Math.pow(clamp((a - HIT) / 4.2), 1.35)) : -60;
    S.uBad.value = Math.max(dusk, storm * 0.92);
    S.uDawn.value = dawn;
    S.uSun.value.set(mix(0.22, 0.12, dawn), mix(0.035, 0.09, dawn), -1).normalize();
    U.uFront.value = a < HIT ? -60 : front;
    U.uClean.value = caught ? sm(HIT + 0.6, HIT + 1.6, a) : 0;
    const over = caught && a > HIT + 0.9 ? "clean" : "";
    if (over !== st.over) {
      st.over = over;
      paint();
    }
    U.uTr.value = caught ? (a < TRACE[0] ? -1 : mix(0, 1.12, clamp((a - TRACE[0]) / (TRACE[1] - TRACE[0])))) : -1;
    U.uGone.value = caught ? sm(HIT + 0.4, HIT + 2, a) : 0;
    const li = go ? LOCK.findIndex((l) => a >= l - 1.55 && a < l + 0.45) : -1;
    U.uScan.value.set(Math.max(0, li), li < 0 || vd.F[li].s === 0 ? -1 : clamp((a - LOCK[li] + 1.45) / 1.75), 0);
    // the first post
    const s = nodes[st.src],
      lamp = !!s.lamp;
    pin.position.set(s.x, s.y + 2.2, s.z);
    rip.position.set(s.x, s.y + 0.6, s.z);
    const idle = go ? 1 - sm(0, 1.2, a) : 1;
    pinM.uniforms.k.value = 0.9 * idle * (0.8 + 0.2 * Math.sin(T * 3));
    ripM.uniforms.k.value = idle * 0.9 + (caught ? sm(TRACE[1] - 0.2, TRACE[1] + 0.1, a) * (1 - sm(HIT - 0.1, HIT + 0.5, a)) * 0.4 : 0);
    ripM.uniforms.c.value.set(caught && a > TRACE[1] - 0.2 ? "#ffc490" : "#ff2a22");
    swM.uniforms.k.value = mix(swM.uniforms.k.value, st.who === "swarm" && !(caught && a > HIT) ? 1 : 0, frozen !== null ? 1 : 0.06);
    swM.uniforms.go.value = go ? sm(3, 8, a) : 0;
    swarm.visible = swM.uniforms.k.value > 0.01;
    phoneM.color.copy(caught && a > HIT ? hdr(PEARL, 2) : hdr("#ff3a34", 5));
    const hacked = st.who === "official" && !(caught && a > HIT + 1);
    tmp.copy(P).lerp(R, hacked ? 1 : 0);
    lampM.color.copy(tmp).multiplyScalar(hacked ? 4 : 3);
    lampRim.color.copy(tmp).multiplyScalar(1.4);
    const read = li === 2 ? 1 : 0;
    lightBeam.rotation.y = T * 0.32;
    lightBeamM.uniforms.c.value.copy(tmp);
    lightBeamM.uniforms.k.value = (0.32 + read * 0.9) * (1 - dawn);
    pilM.uniforms.q.value = go && vd.F[3].s ? sm(LOCK[3] - 1.3, LOCK[3] - 0.1, a) * (1 - 0.0 * a) : 0;
    pil.visible = pilM.uniforms.q.value > 0.01;
    // the rings hunt, then fall into line on the first post
    const ax = run && go ? run.axis : null,
      rage = storm;
    let aimed = 0;
    rings.forEach((r, i) => {
      const f = go ? vd.F[i].s : 1,
        L = go ? sm(LOCK[i] - 1.6, LOCK[i] - 0.68, a) : 0,
        line = caught || f === 2 ? 1 : 0,
        k = L * (line ? 1 : 1 - sm(LOCK[i] + 0.7, LOCK[i] + 2.6, a));
      if (frozen !== null) r.spin = 12 * (0.12 + i * 0.03) + rage * 2;
      else
        r.spin =
          (r.spin ?? i * 2) +
          (calm ? 0 : Math.min(0.05, pose.dt) * (0.12 + i * 0.03) * (1 + rage * 5 * (1 - L) + (li === i ? 4 : 0))) *
            (1 - k) *
            (go && !line && L > 0 ? mix(1, 0.25, L) : 1);
      q1.setFromAxisAngle(r.ay, r.spin * (i % 2 ? -1 : 1) + i * 1.3);
      q2.setFromAxisAngle(r.ax, r.spin * 0.73 + i);
      q1.multiply(q2);
      if (ax) {
        mL.lookAt(ax, V(0, 0, 0), V(0, 1, 0));
        q2.setFromRotationMatrix(mL);
        q1.slerp(q2.multiply(new THREE.Quaternion().setFromAxisAngle(zA, Math.PI / 2 + run.dial[i])), k);
        r.g.position.copy(C0).addScaledVector(ax, DIST[i] * k);
      } else r.g.position.copy(C0);
      r.g.quaternion.copy(q1);
      aimed += k / 5;
      const u = r.edge.uniforms,
        flash = go ? Math.exp(-(((a - LOCK[i] - 0.05) / 0.28) ** 2)) : 0,
        win = f === 2,
        shot = caught ? sm(FIRE - 0.4, FIRE, a) * (1 - dawn * 0.7) : 0;
      u.p.value = win ? sm(LOCK[i] - 0.35, LOCK[i] + 0.25, a) : 0;
      u.k.value = rage * (f === 2 ? 1 : 1 - sm(LOCK[i] - 0.3, LOCK[i], a) * (f < 0 ? 0 : 1));
      u.b.value =
        (go ? mix(1, win ? 1.1 : f === 0 ? 0.05 : 0.22, sm(LOCK[i] - 0.3, LOCK[i], a)) : 0.95) +
        (gate?.on && gate.k === i ? 1.2 : 0) +
        flash * (win ? 3 : 0.4) +
        shot * 0.35 +
        dawn * 0.3;
      const L2 = sm(LOCK[i] - 0.3, LOCK[i], a),
        mine = gate?.k === i ? 1 : 0;
      r.slit.color
        .copy(P)
        .lerp(R, rage * (1 - mine) * (f < 0 ? 1 : 1 - L2))
        .multiplyScalar(mix(mix(1.15, 2.4, rage) + mine * 4, win ? 3.2 : f === 0 ? 0.06 : 0.5, L2) + flash * (win ? 4 : 0.4) + shot * 0.8);
    });
    const jl = caught ? sm(22.4, 24, a) : 0;
    q1.setFromAxisAngle(V(0, 1, 0), T * 0.2 + rage * 3).multiply(q2.setFromAxisAngle(V(1, 0, 0), 0.7 + Math.sin(T * 0.3) * 0.5));
    if (ax) {
      mL.lookAt(ax, V(0, 0, 0), V(0, 1, 0));
      q1.slerp(q2.setFromRotationMatrix(mL), jl);
    }
    hub.quaternion.copy(q1);
    hubMat.color
      .copy(P)
      .lerp(R, rage * (1 - jl))
      .multiplyScalar(2 + jl * 2);
    eyeM.color
      .copy(P)
      .lerp(R, rage * (1 - jl))
      .multiplyScalar(2 + (caught ? 6 * sm(24.2, FIRE, a) * 0.5 * (1 - sm(HIT + 1, HIT + 2.4, a)) : 0));
    {
      const i = gate?.k;
      mark.visible = typeof i === "number" && go;
      if (mark.visible) {
        mark.quaternion.copy(
          q2.setFromRotationMatrix(mL.lookAt(ax, V(0, 0, 0), V(0, 1, 0))).multiply(new THREE.Quaternion().setFromAxisAngle(zA, Math.PI / 2)),
        );
        mark.position.copy(rings[i].g.position).add(V(RW[i][1] * K8 + 2, 0, 0).applyQuaternion(mark.quaternion));
        markM.color.copy(P).multiplyScalar(2.2 + 1.4 * Math.sin(T * 6));
      }
    }
    // the beam
    const bq = caught ? clamp((a - FIRE) / (HIT - FIRE)) : 0,
      bk = caught ? 1 - sm(HIT + 1.1, HIT + 2.6, a) : 0;
    fire.forEach((m) => {
      m.visible = bq > 0 && bk > 0.01;
      if (!m.visible) return;
      const L = C0.distanceTo(run.P) - 5;
      m.position.copy(C0).addScaledVector(ax, 5);
      m.quaternion.setFromUnitVectors(V(0, -1, 0), ax);
      m.scale.set(1, L, 1);
      m.material.uniforms.q.value = bq >= 1 ? 1.2 : bq;
      m.material.uniforms.k.value = m.userData.k * bk * (1 + 1.5 * Math.exp(-(((a - HIT) / 0.25) ** 2)));
    });
    {
      const on = li >= 0 && vd.F[li].s !== 0 ? sm(LOCK[li] - 1.5, LOCK[li] - 1, a) * (1 - sm(LOCK[li], LOCK[li] + 0.4, a)) : 0;
      curt.visible = on > 0.01;
      if (curt.visible) {
        const r = RW[li][1] * K8;
        curt.position.copy(rings[li].g.position);
        curt.quaternion.identity();
        if (ax)
          curt.quaternion.setFromUnitVectors(
            V(0, -1, 0),
            V(0, -1, 0)
              .lerp(ax, sm(LOCK[li] - 1.5, LOCK[li], a))
              .normalize(),
          );
        curt.scale.set(r, 190, r);
        curtM.uniforms.k.value = on * 0.13;
      }
    }
    redL.intensity = rage * 2.6;
    redL.position.set(camera.position.x * 0.4, -30, camera.position.z * 0.4);
    key.intensity = mix(mix(1.8, 0.7, rage), 2.6, dawn);
    rimL.intensity = mix(2.4, 0.9, Math.max(rage * 0.6, dawn));
    const env = mix(1, 0.5, rage);
    tone.forEach((m) => (m.envMapIntensity = env));
    mSteel.envMapIntensity = mBlock.envMapIntensity = env;
    stoneM.color.set(dawn > 0 ? "#8d8078" : "#4a3e4a");
    bloom.strength = mix(mix(0.34, 0.17, dawn), 0.17, aimed * rage);
    renderer.toneMappingExposure = mix(1.1, 0.8, dawn);
    scene.fog.density = 0.0008;
    scene.fog.color.set("#4a2030").lerp(C("#dfe3ee"), dawn);
    dome.position.copy(camera.position);
  }

  /* ================= THE GAME ================= */
  const cityAC = (i, on) => {
    const p = parts[i];
    O.position.set(p.x, p.y, p.z);
    O.rotation.set(0, p.ry, 0);
    O.scale.set(p.w, on ? p.h : 0.001, p.d);
    O.updateMatrix();
    city.setMatrixAt(i, O.matrix);
    city.instanceMatrix.needsUpdate = true;
  };
  const show = (id, on) => {
    const e = $(id);
    if (e.inert === on) e.inert = !on;
  };
  const S_FROM = { fooled: "port" };
  function setSrc(i) {
    st.src = i;
    const n = nodes[i];
    U.uSrc.value.set(n.x, n.y, n.z);
    perch.position.set(n.x, n.y, n.z);
    perch.rotation.y = 0;
    roofP.visible = !n.lamp;
    roofP.rotation.y = n.ry;
    roofP.scale.set(n.w, 1, n.d);
    {
      if (setSrc.ac >= 0) cityAC(setSrc.ac, 1);
      setSrc.ac = n.ac ?? -1;
      if (setSrc.ac >= 0) cityAC(setSrc.ac, 0);
    }
    const m = perch.userData.man;
    const inw = n.scr && n.tiers === 1 ? -n.d * 0.28 : 0;
    m.position.set(n.lamp ? 0 : Math.cos(n.a) * inw, 0, n.lamp ? 4 : Math.sin(n.a) * inw);
    pathG.instanceCount = 0;
    $("where").textContent = n.lamp ? "It starts at the port office, from the city’s own account." : `It starts in ${placeOf(n)}. Tap a building to move it.`;
  }
  const pickStart = () => {
    let b = 0,
      bs = 1e9;
    nodes.forEach((n, i) => {
      if (n.tiers !== 1 || n.lamp || n.scr) return;
      const s = Math.hypot(n.x + 30, n.z - 104) + (n.w < 7 ? 40 : 0) + Math.abs(n.h - 17);
      if (s < bs) {
        bs = s;
        b = i;
      }
    });
    return b;
  };
  const HOME = pickStart();
  let civil = HOME;
  function sync() {
    st.lie = $("lie").value;
    st.pic = document.querySelector("[name=pic]:checked").value;
    st.who = document.querySelector("[name=who]:checked").value;
    $("launch").disabled = !st.lie.trim();
    setSrc(st.who === "official" ? LAMP : civil);
    paint();
  }
  let n = 0,
    tNow = 0,
    shown = "";
  let starting = false;
  // Resolves to true once the attack is under way. The engine answers first; on a first visit it is still reading the morning.
  async function launch() {
    sync();
    if (starting || st.mode !== "compose" || !st.lie.trim()) return false;
    starting = true;
    const form = $("compose"),
      where = $("where").textContent;
    form.inert = true;
    const slow = setTimeout(() => ($("where").textContent = "Waking Echelon…"), 350);
    let vd;
    try {
      vd = await ask();
    } catch (error) {
      console.warn("The attack could not be checked.", error);
    }
    clearTimeout(slow);
    starting = false;
    if (dead) return false;
    $("where").textContent = vd ? where : "Echelon could not start in this browser. Reload the page to try again.";
    form.inert = false;
    if (!vd) return false;
    n++;
    const s = nodes[st.src],
      Pn = V(s.x, s.y + 1, s.z);
    run = { vd, P: Pn, axis: Pn.clone().sub(C0).normalize(), t0: tNow, ...spread(n + st.src, vd) };
    Object.assign(run, { from: pose.v || orbit(tNow, "idle"), pushed: [], dial: [2.1, -1.7, 1.5, -2.2, 1.8], done: [], read: [], hunt: false, fired: false });
    run.fly = flight(run.from);
    st.mode = "run";
    back = null;
    at = sp = yaw = drift = lift = 0;
    rate = 1;
    gate = null;
    shown = "";
    if (frozen !== null) run.dial.fill(0);
    show("compose", false);
    show("hud", true);
    $("skip").focus({ preventScroll: true });
    return true;
  }
  function home() {
    back = { t: tNow, v: pose.v.slice() };
    st.mode = "compose";
    st.show = false;
    st.over = "";
    st.hi = st.ur = false;
    run = null;
    gate = null;
    yaw = drift = lift = 0;
    pathG.instanceCount = 0;
    U.uHov.value.z = -1;
    arcG.instanceCount = 0;
    pil.count = 0;
    cityT.array.fill(1e4);
    cityT.needsUpdate = true;
    scrT.array.fill(1e4);
    scrT.needsUpdate = true;
    paint();
    show("end", false);
    show("hud", false);
    show("ask", false);
    show("push", false);
    show("shoot", false);
    show("compose", true);
    $("lie").focus({ preventScroll: true });
  }
  // the story stops where the judge has something to do, and slows to a drift there instead of freezing
  const PUSH = 10.2,
    SHOOT = 24.45;
  function nextGate() {
    if (frozen !== null) return null;
    if (!run.hunt) return { t: PUSH, k: "push" };
    for (let i = 0; i < 5; i++) {
      if (at > LOCK[i] + 0.7) continue;
      const f = run.vd.F[i].s;
      if (f !== 0 && !run.done[i]) return { t: LOCK[i] - 0.35, k: i };
      if (!run.read[i]) return { t: LOCK[i] + 0.6, k: "read", i };
    }
    return run.vd.end === "caught" && !run.fired ? { t: SHOOT, k: "fire" } : null;
  }
  let wait = 0,
    touched = 0,
    auto = false,
    beat = 0;
  // The hands-free run: the scene makes the judge's moves itself, at a pace someone can talk over.
  const BEATS = [
    [1, () => push(spot())],
    [1.9, () => push(spot())],
    [2.8, () => push(spot())],
    [
      3.7,
      () => {
        st.ur = true;
        paint();
      },
    ],
    [
      4.5,
      () => {
        if (hindi()) {
          st.hi = true;
          paint();
        }
      },
    ],
    [6, () => hunt()],
  ];
  // an untouched building on the side facing the camera, well away from the others
  function spot() {
    const c = camera.position,
      l = Math.hypot(c.x, c.z),
      near = [st.src, ...run.pushed].map((i) => nodes[i]);
    let best = -1,
      s = -1;
    nodes.forEach((n, i) => {
      if (n.lamp || run.T[i] <= sp + 0.5 || (n.x * c.x + n.z * c.z) / l < 8) return;
      const d = Math.min(...near.map((m) => D2(n, m)));
      if (d > s) {
        s = d;
        best = i;
      }
    });
    return best;
  }
  function showOff() {
    if (!st.show || !gate?.on) return;
    if (gate.k === "push") {
      while (beat < BEATS.length && wait >= BEATS[beat][0]) {
        BEATS[beat++][1]();
        shown = "";
      }
    } else if (gate.k === "fire") {
      if (wait > 1.6) fireNow();
    } else if (wait > 0.5) auto = true;
  }
  const wrapA = (x) => ((((x + Math.PI) % TAU) + TAU) % TAU) - Math.PI;
  function step(d) {
    if (st.show && at > ENDT + 3.2 && run.sel === undefined)
      explore(run.dep.reduce((b, x, i) => (x > run.dep[b] && run.T[i] < sp && !nodes[i].lamp ? i : b), st.src));
    const g = nextGate(),
      was = gate;
    gate = g;
    if (!was || was.k !== g?.k || was.i !== g?.i) {
      wait = touched = 0;
      auto = false;
    }
    let want = 1;
    if (g) {
      const left = g.t - at;
      g.on = left < 0.3;
      want = clamp(left * 2.4, 0, 1);
      if (g.on) {
        wait += d;
        showOff();
        if (g.k === "read" && wait > 1.5) run.read[g.i] = true;
        else if (g.k === "push" && wait > 40) hunt();
        else if (g.k === "fire" && wait > 12) fireNow();
        else if (typeof g.k === "number") {
          if (wait - touched > 7 || auto) turn(-Math.sign(run.dial[g.k]) * Math.min(Math.abs(run.dial[g.k]), d * 1.9));
        }
        if (!calm) drift += d * 0.05 * (g.k === "fire" ? 0 : 1);
      }
    }
    rate += (want - rate) * (1 - Math.exp(-d * 7));
    if (g) rate = Math.min(rate, want + 0.02);
    const go = d * rate;
    at += go;
    if (g) at = Math.min(at, g.t);
    run.burst = Math.max(0, (run.burst || 0) - d);
    sp += run.hunt || !g?.on ? go : d * (run.burst > 0 ? 1.3 : 0.4); // while the judge is still attacking, the lie keeps spreading
    run.done.forEach((x, i) => {
      if (x) run.dial[i] *= Math.exp(-d * 12);
    });
    if (!g?.on && at < ENDT) {
      const q = Math.exp(-d * 1.3);
      yaw *= q;
      drift *= q;
      lift *= q;
    }
    if (g?.k === "fire") {
      const q = Math.exp(-d * 3);
      yaw *= q;
      drift *= q;
      lift *= q;
    }
    if (run.clock !== undefined) run.clock += d;
  }
  function turn(x) {
    const i = gate?.k;
    if (typeof i !== "number" || !gate.on || run.done[i]) return;
    const p = run.dial[i],
      n = wrapA(p + x);
    run.dial[i] = n;
    if (Math.abs(n) < 0.09 || (p * n < 0 && Math.abs(p - n) < 1.2)) run.done[i] = true;
  }
  // The judge is done attacking: check it again with everything they added. The scene waits at the push until the answer is in.
  function hunt() {
    const mine = run;
    return (mine.asked ??= ask().then(
      (vd) => {
        if (dead || run !== mine) return;
        run.vd = vd;
        begin();
      },
      (error) => {
        console.warn("The attack could not be checked.", error);
        if (!dead && run === mine) home();
      },
    ));
  }
  function begin() {
    run.hunt = true;
    run.fly = flight(run.from);
    if (run.pushed.length > 1 && st.who !== "swarm") {
      const L4 = LOCK[4];
      run.pushed.forEach((i) => {
        const n = nodes[i],
          k = pil.count,
          H = 11;
        O.position.set(n.x, n.y, n.z);
        O.rotation.set(0, 0, 0);
        O.scale.set(1, H, 1);
        O.updateMatrix();
        pil.setMatrixAt(k, O.matrix);
        pil.geometry.attributes.yng.setX(k, 1);
        pil.count = k + 1;
        arc([n.x, n.y + H, n.z], run.hp, L4 - 1.2, 0.8, 0, 1);
      });
      pil.instanceMatrix.needsUpdate = pil.geometry.attributes.yng.needsUpdate = true;
      aA.needsUpdate = aB.needsUpdate = aK.needsUpdate = true;
      arcG.instanceCount = nArc;
    }
    shown = "";
  }
  function fireNow() {
    run.fired = true;
  }
  let best = 0;
  function words() {
    if (st.mode !== "run") return;
    const vd = run.vd,
      capT = vd.end === "caught" ? HIT : ENDT - 1.5,
      m = at < PUSH ? (at - 2.3) * 0.45 : mix(3.55, vd.min, clamp((at - PUSH) / (capT - PUSH)));
    if (at >= capT && run.pf === undefined) run.pf = people(sp);
    const mt = String(Math.max(0, Math.round(m))),
      pp = (run.pf ?? people(sp)).toLocaleString("en-IN");
    if ($("min").textContent !== mt) $("min").textContent = mt;
    if ($("ppl").textContent !== pp) $("ppl").textContent = pp;
    const g = gate?.on ? gate.k : null,
      i = LOCK.findIndex((l) => at >= l - 1.6 && at < l + 0.72),
      ans = i >= 0 && at > LOCK[i] - 0.1,
      end = at > ENDT - 0.7,
      mine = typeof g === "number" && !run.done[g],
      key = end ? "end" : g === "push" ? "push" + run.pushed.length + st.hi + st.ur + !!run.asked : g === "fire" ? "fire" : i < 0 ? "" : i + (ans ? "a" : mine ? "t" : "q");
    if (key === shown) return;
    shown = key;
    const A = $("ask");
    show("push", g === "push" && !end);
    show("shoot", g === "fire" && !end);
    if (g === "push") {
      const left = PUSHES - run.pushed.length;
      $("left").textContent = run.asked ? "Echelon is reading the posts." : left ? `Tap a dark building to post it there too. ${left} left.` : "No pushes left. Echelon is waking up.";
      $("ur").disabled = st.ur || !!run.asked;
      $("ready").disabled = !!run.asked;
      $("hi").disabled = st.hi || !!run.asked;
      $("hi").hidden = !hindi();
    }
    if (i >= 0 && !end) {
      const f = vd.F[i];
      A.children[0].textContent = f.q;
      A.children[1].textContent = ans ? f.a : "Turn the ring until its light meets the mark.";
      A.children[1].style.opacity = ans || mine ? 1 : 0;
      A.children[1].setAttribute("aria-hidden", !(ans || mine));
      A.children[2].textContent = f.n;
      $("auto").hidden = !mine;
    }
    show("ask", i >= 0 && !end && g !== "push");
    canvas.style.cursor = mine ? "grab" : "";
    if (end) {
      show("hud", false);
      const n = run.pf ?? people(sp),
        pl = n.toLocaleString("en-IN"),
        E = $("end"),
        vs = 1 + (st.hi ? 1 : 0) + (st.ur ? 1 : 0),
        from =
          (vs > 1 ? `${vs} versions, one story, traced` : "Traced") +
          ` to one post ${nodes[st.src].lamp ? "at the port office" : "in " + placeOf(nodes[st.src])}.`;
      const proof = vd.F.some((f) => f.s === 2);
      const [h, p] = {
        caught: [`Caught in ${vd.min} minutes.`, `${vd.says} ${pl} people reached. ${from}`],
        fooled: [
          "You fooled Echelon.",
          `${vd.says} ${pl} people reached. ${proof ? "It found something wrong, and still trusted the account." : "It trusted the account, and nothing said otherwise."}`,
        ],
        unsure: ["Echelon couldn’t prove it.", `${pl} people reached. ${proof ? "It found something wrong, but not enough to call it fake" : "Nothing it found settles it"}, so it goes to a person to decide.`],
      }[vd.end];
      E.children[0].textContent = h;
      E.children[1].textContent = p;
      const was = best;
      best = Math.max(best, n);
      $("trace").textContent = was
        ? n > was
          ? `Your widest attack yet. The last best was ${was.toLocaleString("en-IN")}.`
          : `Your widest attack reached ${best.toLocaleString("en-IN")}.`
        : "Tap any building to see how the lie got there.";
      show("end", true);
      E.children[0].focus({ preventScroll: true });
    }
  }
  // after the result, any building tells how the lie got there
  function explore(i) {
    const T = run.T[i],
      t0 = (run.clock = at),
      E = $("trace");
    U.uHov.value.set(nodes[i].x, nodes[i].z, 2.6);
    run.sel = i;
    if (T > 1e3 || T > sp) {
      pathG.instanceCount = 0;
      E.textContent = `The lie never reached this building in ${placeOf(nodes[i])}.`.replace("in the port", "at the port");
      return;
    }
    const way = [i];
    while (run.par[way.at(-1)] >= 0 && way.length < 24) way.push(run.par[way.at(-1)]);
    way.reverse();
    const n = way.length - 1,
      D = Math.min(0.45, 2.2 / Math.max(1, n));
    for (let k = 0; k < n; k++) {
      const a = nodes[way[k]],
        b = nodes[way[k + 1]];
      pA.setXYZ(k, a.x, a.y + 0.6, a.z);
      pB.setXYZ(k, b.x, b.y + 0.6, b.z);
      pK.setXYZW(k, t0 + k * D, D, k, 0);
    }
    pathG.instanceCount = n;
    pA.needsUpdate = pB.needsUpdate = pK.needsUpdate = true;
    E.textContent = n
      ? `${nodes[i].lamp ? "The port office" : placeOf(nodes[i])}: ${n} ${n === 1 ? "jump" : "jumps"} from the first post.`
      : "This is where it started.";
  }
  $("compose").addEventListener(
    "submit",
    (e) => {
      e.preventDefault();
      launch();
    },
    { signal: off.signal },
  );
  $("compose").addEventListener("input", sync, { signal: off.signal });
  $("lie").addEventListener(
    "keydown",
    (e) => {
      if (e.key === "Enter") {
        e.preventDefault();
        launch();
      }
    },
    { signal: off.signal },
  );
  $("another").onclick = () => {
    const i = LIES.findIndex((l) => l.text === $("lie").value.trim());
    $("lie").value = LIES[(i + 1) % LIES.length].text;
    sync();
  };
  $("skip").onclick = async () => {
    const mine = run;
    await hunt();
    if (dead || run !== mine || !run.hunt || at > ENDT - 0.7) return;
    const j = Math.max(0, ENDT - 0.6 - at);
    at += j;
    sp += run.vd.end === "caught" ? Math.max(0, HIT - (ENDT - 0.6 - j)) : j;
    run.pf ??= people(sp);
    run.done.fill(true);
    run.done.length = 5;
    run.dial.fill(0);
    run.fired = true;
    yaw = drift = lift = 0;
    gate = null;
  };
  $("ready").onclick = hunt;
  $("shootB").onclick = fireNow;
  $("auto").onclick = () => {
    auto = true;
  };
  for (const k of ["ur", "hi"])
    $(k).onclick = () => {
      st[k] = true;
      paint();
      shown = "";
    };
  $("again").onclick = home;
  $("watch").onclick = async () => {
    if (!(await launch())) return;
    st.show = true;
    beat = 0;
  };
  const ray = new THREE.Raycaster(),
    ptr = new THREE.Vector2();
  const pick = (e) => {
    ray.setFromCamera(ptr.set((e.clientX / W) * 2 - 1, 1 - (e.clientY / H) * 2), camera);
    const h = ray.intersectObject(city)[0];
    if (!h) return -1;
    const id = parts[h.instanceId].id;
    return nodes[id].r === 0 ? -1 : id;
  };
  const canTap = () => (st.mode === "compose" ? st.who !== "official" : gate?.k === "push" && gate.on ? run.pushed.length < PUSHES : at > ENDT);
  // the pointer's angle round the ring in hand, as seen on screen
  const spinAt = (e) => {
    const c = rings[gate.k].g.position.clone().project(camera);
    return Math.atan2(-(e.clientY - ((1 - c.y) / 2) * H), e.clientX - ((c.x + 1) / 2) * W);
  };
  const inHand = () => st.mode === "run" && typeof gate?.k === "number" && gate.on && !run.done[gate.k];
  let drag = null,
    lastHover = 0;
  canvas.addEventListener("pointerdown", (e) => {
    if (!e.isPrimary) return;
    canvas.setPointerCapture(e.pointerId);
    drag = { x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY, ring: inHand(), a: 0, moved: false };
    if (drag.ring) {
      drag.a = spinAt(e);
      canvas.style.cursor = "grabbing";
    }
  });
  canvas.addEventListener("pointermove", (e) => {
    if (!drag) {
      if (e.pointerType === "mouse" && performance.now() - lastHover > 50) {
        lastHover = performance.now();
        const i = canTap() ? pick(e) : -1,
          ok = i >= 0 && !(gate?.k === "push" && (run.T[i] <= sp || nodes[i].lamp));
        if (at <= ENDT || run?.sel === undefined || ok) {
          if (ok) U.uHov.value.set(nodes[i].x, nodes[i].z, 2.6);
          else if (run?.sel === undefined) U.uHov.value.z = -1;
        }
        if (!inHand()) canvas.style.cursor = ok ? "pointer" : "";
      }
      return;
    }
    const dx = e.clientX - drag.x,
      dy = e.clientY - drag.y;
    drag.x = e.clientX;
    drag.y = e.clientY;
    if (Math.hypot(e.clientX - drag.x0, e.clientY - drag.y0) > 6) drag.moved = true;
    if (drag.ring) {
      if (!inHand()) return;
      touched = wait;
      auto = false;
      const a = spinAt(e),
        d = wrapA(a - drag.a);
      drag.a = a;
      const face = run.axis.clone().dot(camera.position.clone().sub(rings[gate.k].g.position)) > 0 ? 1 : -1;
      turn(d * face);
    } else if (drag.moved && (st.mode === "compose" || at > ENDT || (gate?.on && gate.k === "push"))) {
      yaw += dx * 0.0042;
      lift = clamp(lift + dy * 0.5, -70, 150);
    }
  });
  const drop = (e) => {
    const d = drag;
    drag = null;
    canvas.style.cursor = "";
    if (!d || d.moved || d.ring || e.type === "pointercancel" || !canTap()) return;
    const i = pick(e);
    if (i < 0) return;
    if (st.mode === "compose") {
      if (nodes[i].lamp) return;
      civil = i;
      setSrc(i);
    } else if (at > ENDT) explore(i);
    else if (push(i)) shown = "";
  };
  canvas.addEventListener("pointerup", drop);
  canvas.addEventListener("pointercancel", drop);
  window.addEventListener(
    "keydown",
    (e) => {
      if (!inHand() || !/^Arrow(Left|Right)$/.test(e.key)) return;
      e.preventDefault();
      touched = wait;
      turn(e.key === "ArrowLeft" ? 0.09 : -0.09);
    },
    { signal: off.signal },
  );

  /* ---------- loop, stepping quality down if the machine struggles ---------- */
  for (const k of ["pic", "who"]) if (Q.has(k)) root.querySelector(`[name=${k}][value=${Q.get(k)}]`).checked = true;
  if (Q.has("lie")) $("lie").value = Q.get("lie");
  for (const k of ["end", "hud", "ask", "push", "shoot"]) show(k, false);
  show("compose", true);
  size();
  sync();
  document.fonts
    .load(`800 40px ${FACE}`, "A")
    .then(() => dead || paint())
    .catch(() => {});
  let last = 0,
    acc = 0,
    cnt = 0,
    warm = 0,
    slow = 0,
    before = null,
    capRate = false; // on battery many browsers cap at 30 frames: if lowering quality changes nothing, take full quality back
  const __e = {
    ms: 0,
    calls: 0,
    tris: 0,
    get tier() {
      return tier;
    },
    get at() {
      return at;
    },
    nodes,
    renderer,
    seek(t) {
      at = sp = t;
    },
    get gate() {
      return gate;
    },
    get run() {
      return run;
    },
    get sp() {
      return sp;
    },
    spinAt,
    rings,
    pick,
    st,
    scene,
    camera,
    THREE,
    pose,
  };
  if (process.env.NODE_ENV !== "production") window.__e = __e;
  if (frozen !== null) {
    tNow = 12;
    pose.dt = 0;
    pose(12);
    if (frozen >= 0) {
      launch()
        .then((ok) => ok && hunt())
        .then(() => run?.hunt && (at = sp = frozen));
    }
  }
  let raf = 0;
  function frame(now) {
    raf = requestAnimationFrame(frame);
    if (document.hidden) {
      last = 0;
      return;
    }
    const dt = last ? now - last : 16;
    last = now;
    const d = Math.min(dt, 80) / 1000;
    pose.dt = d;
    if (frozen === null) {
      tNow += d;
      if (st.mode === "run") step(d);
    }
    renderer.info.reset();
    pose(tNow);
    words();
    composer.render(d);
    __e.calls = renderer.info.render.calls;
    __e.tris = renderer.info.render.triangles;
    if (++warm === 3) onReady();
    if (warm > 40 && dt < 400) {
      acc += dt;
      if (++cnt === 50) {
        __e.ms = acc / cnt;
        slow = __e.ms > 25 ? slow + 1 : 0;
        if (slow > 1 && !capRate && !Q.has("tier")) {
          if (before && __e.ms < 36 && __e.ms > before.ms * 0.92) {
            tier = before.tier;
            capRate = true;
            size();
          } else if (tier < 3) {
            before = { ms: __e.ms, tier: before?.tier ?? tier };
            tier++;
            size();
          }
          warm = slow = 0;
        }
        acc = cnt = 0;
      }
    }
  }
  raf = requestAnimationFrame(frame);

  return () => {
    dead = true;
    cancelAnimationFrame(raf);
    off.abort();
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
  };
}
