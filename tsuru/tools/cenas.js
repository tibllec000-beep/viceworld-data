/* Cenas com personagens para abrir e fechar o vídeo do tsuru.
   Script clássico, injetado pelo tools/video.mjs depois que a página carrega.
   Usa o THREE e o renderer da página (window.tsuru.internals).
   window.cenas.render('intro' | 'outro', t) desenha um quadro no instante t (s). */
(() => {
  const { THREE, renderer, stateToGroup, stopLoop } = window.tsuru.internals;
  const PI = Math.PI;
  const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
  const ease = x => x * x * (3 - 2 * x);
  const seg = (t, a, b) => ease(clamp((t - a) / (b - a)));
  const lerp = (a, b, t) => a + (b - a) * t;
  // "pop": cresce passando um pouco do tamanho final e volta (efeito elástico)
  const pop = (t, a, d = 0.35) => { const x = clamp((t - a) / d); return x <= 0 ? 0.0001 : x >= 1 ? 1 : 1 - Math.pow(1 - x, 3) + Math.sin(x * PI) * 0.25; };
  const hop = (t, a, d = 0.4, h = 0.22) => { const x = clamp((t - a) / d); return Math.sin(x * PI) * h; };
  // interpola uma lista de poses [[tempo, {campos}], ...]
  function keys(t, list) {
    if (t <= list[0][0]) return { ...list[0][1] };
    for (let i = 0; i < list.length - 1; i++) {
      const [ta, a] = list[i], [tb, b] = list[i + 1];
      if (t <= tb) { const e = ease((t - ta) / (tb - ta)), o = {}; for (const k in a) o[k] = lerp(a[k], b[k] ?? a[k], e); return o; }
    }
    return { ...list[list.length - 1][1] };
  }

  const scene = new THREE.Scene();
  const INK = '#1f1a2e';   // cor dos contornos
  // céu desenhado em 2D (nuvens com contorno grosso), uma versão por formato
  function skyTex(w, h) {
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    const g = c.getContext('2d'), gr = g.createLinearGradient(0, 0, 0, h);
    gr.addColorStop(0, '#8fd0f5'); gr.addColorStop(0.55, '#c9ecff'); gr.addColorStop(1, '#ffe6ef');
    g.fillStyle = gr; g.fillRect(0, 0, w, h);
    const s = Math.min(w, h) / 720;
    const cloud = (x, y, k) => {
      const blobs = [[-70, 10, 48], [-25, -22, 62], [35, -12, 54], [80, 14, 40], [0, 18, 50]];
      const path = () => { g.beginPath(); for (const [dx, dy, r] of blobs) { g.moveTo(x + (dx + r) * k * s, y + dy * k * s); g.arc(x + dx * k * s, y + dy * k * s, r * k * s, 0, 2 * PI); } };
      g.lineJoin = 'round'; g.lineWidth = 14 * k * s; g.strokeStyle = INK; path(); g.stroke();
      g.fillStyle = '#ffffff'; path(); g.fill();
      g.fillStyle = '#e3f1fb'; g.beginPath(); g.ellipse(x + 10 * k * s, y + 40 * k * s, 95 * k * s, 16 * k * s, 0, 0, 2 * PI); g.fill();
    };
    if (w > h) { cloud(w * 0.13, h * 0.2, 1.0); cloud(w * 0.86, h * 0.14, 0.8); cloud(w * 0.55, h * 0.33, 0.55); }
    else { cloud(w * 0.2, h * 0.24, 1.0); cloud(w * 0.82, h * 0.33, 0.75); cloud(w * 0.6, h * 0.12, 0.55); }
    const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }
  const skies = { land: skyTex(1280, 720), port: skyTex(720, 1280) };
  scene.add(new THREE.HemisphereLight(0xffffff, 0xd8b8b0, 1.0));
  const sun = new THREE.DirectionalLight(0xfff3e6, 2.2);
  sun.position.set(1.5, 4, 3); sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -2.5, right: 2.5, top: 2.5, bottom: -2.5, near: 0.5, far: 12 });
  sun.shadow.bias = -0.0005; sun.shadow.radius = 4;
  scene.add(sun);
  // sombreamento "cel": 3 faixas de luz, sem degradê
  const ramp = new THREE.DataTexture(new Uint8Array([110, 190, 255]), 3, 1, THREE.RedFormat);
  ramp.minFilter = ramp.magFilter = THREE.NearestFilter; ramp.needsUpdate = true;
  const M = (c, o = {}) => { const { roughness, metalness, ...rest } = o; return new THREE.MeshToonMaterial({ color: c, gradientMap: ramp, ...rest }); };

  const floor = new THREE.Mesh(new THREE.CircleGeometry(14, 96), M('#ffd2bf'));
  floor.rotation.x = -PI / 2; floor.receiveShadow = true; scene.add(floor);
  // horizonte desenhado: uma linha grossa onde o chão encontra o céu
  const rim = new THREE.Mesh(new THREE.RingGeometry(13.75, 14, 96), new THREE.MeshBasicMaterial({ color: INK }));
  rim.rotation.x = -PI / 2; rim.position.y = 0.002; scene.add(rim);
  const mesh = (geo, mat, parent, pos = [0, 0, 0]) => { const m = new THREE.Mesh(geo, mat); m.position.set(...pos); m.castShadow = true; parent.add(m); return m; };

  /* ---------- rosto 2D ---------- */
  const FACE_PHI = 1.8, FACE_T0 = 0.95, FACE_TH = 1.2, FW = 768, FH = 512, FR = 0.333;
  // posição no desenho a partir do deslocamento (dx, dy) em relação ao centro da cabeça
  const FP = (dx, dy) => [FW / 2 + Math.asin(dx / FR) / FACE_PHI * FW, (PI / 2 - Math.asin(dy / FR) - FACE_T0) / FACE_TH * FH];
  function drawFace(eyes, mouth, { lash }) {
    const c = document.createElement('canvas'); c.width = FW; c.height = FH;
    const g = c.getContext('2d');
    g.lineCap = g.lineJoin = 'round';
    for (const side of [-1, 1]) {   // bochechas
      const [x, y] = FP(0.19 * side, -0.075);
      g.fillStyle = 'rgba(255,120,150,0.55)'; g.beginPath(); g.ellipse(x, y, 62, 36, 0, 0, 2 * PI); g.fill();
      g.strokeStyle = 'rgba(230,80,110,0.75)'; g.lineWidth = 6;
      for (const k of [-1, 0, 1]) { g.beginPath(); g.moveTo(x + k * 20 - 8, y + 11); g.lineTo(x + k * 20 + 8, y - 11); g.stroke(); }
    }
    for (const side of [-1, 1]) {   // olhos
      const [x, y] = FP(0.125 * side, -0.005);
      g.fillStyle = g.strokeStyle = INK;
      if (eyes === 'happy') {
        g.lineWidth = 30; g.beginPath(); g.arc(x, y + 30, 56, PI * 1.12, PI * 1.88); g.stroke();
      } else if (eyes === 'blink') {
        g.lineWidth = 28; g.beginPath(); g.moveTo(x - 52, y + 6); g.quadraticCurveTo(x, y + 32, x + 52, y + 6); g.stroke();
      } else {
        g.beginPath(); g.ellipse(x, y, 54, 72, 0, 0, 2 * PI); g.fill();
        g.fillStyle = '#ffffff';
        g.beginPath(); g.ellipse(x + 17, y - 26, 20, 24, 0, 0, 2 * PI); g.fill();
        g.beginPath(); g.arc(x - 17, y + 30, 11, 0, 2 * PI); g.fill();
        if (lash) { g.lineWidth = 9; g.strokeStyle = INK; g.beginPath(); g.moveTo(x + 44 * side, y - 48); g.lineTo(x + 70 * side, y - 68); g.stroke(); }
      }
    }
    const [mx, my] = FP(0, -0.115);
    g.strokeStyle = INK; g.lineWidth = 15; g.save(); g.translate(mx, my); g.scale(1.9, 1.9); g.translate(-mx, -my);
    if (mouth === 'oh') {
      g.fillStyle = '#b23a48'; g.beginPath(); g.ellipse(mx, my + 4, 20, 26, 0, 0, 2 * PI); g.fill(); g.stroke();
    } else {
      // sorriso aberto: boca preenchida com contorno
      g.fillStyle = '#b23a48';
      g.beginPath(); g.moveTo(mx - 34, my - 8); g.quadraticCurveTo(mx, my + 52, mx + 34, my - 8); g.closePath(); g.fill();
      g.fillStyle = '#ff8a9a'; g.beginPath(); g.ellipse(mx, my + 18, 14, 8, 0, 0, 2 * PI); g.fill();
      g.beginPath(); g.moveTo(mx - 34, my - 8); g.quadraticCurveTo(mx, my + 52, mx + 34, my - 8); g.closePath(); g.stroke();
    }
    g.restore();
    const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
    return tex;
  }
  function setFace(ch, eyes, mouth) {
    const key = eyes + '/' + mouth;
    const tex = ch.faceCache[key] ||= drawFace(eyes, mouth, ch.faceOpts);
    if (ch.face.material.map !== tex) { ch.face.material.map = tex; ch.face.material.needsUpdate = true; }
  }

  /* ---------- contornos grossos (casco invertido, espessura constante na tela) ---------- */
  const outlineMat = new THREE.ShaderMaterial({
    uniforms: { color: { value: new THREE.Color(INK) }, thick: { value: 0.0042 } },
    vertexShader: `uniform float thick;
      void main() {
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vec3 n = normalize(normalMatrix * normal);
        mv.xyz += n * thick * max(0.25, -mv.z);
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: `uniform vec3 color; void main() { gl_FragColor = vec4(color, 1.0); }`,
    side: THREE.BackSide,
  });
  // normais "lisas" (média por posição) para o casco não abrir nas quinas das caixas
  const smoothCache = new Map();
  function smoothGeo(geo) {
    if (smoothCache.has(geo)) return smoothCache.get(geo);
    const g = geo.clone(), p = g.attributes.position, n = g.attributes.normal, acc = new Map();
    const key = i => `${p.getX(i).toFixed(4)},${p.getY(i).toFixed(4)},${p.getZ(i).toFixed(4)}`;
    for (let i = 0; i < p.count; i++) {
      const k = key(i), a = acc.get(k) || [0, 0, 0];
      a[0] += n.getX(i); a[1] += n.getY(i); a[2] += n.getZ(i); acc.set(k, a);
    }
    for (let i = 0; i < p.count; i++) {
      const a = acc.get(key(i)), l = Math.hypot(...a) || 1;
      n.setXYZ(i, a[0] / l, a[1] / l, a[2] / l);
    }
    smoothCache.set(geo, g); return g;
  }
  function addOutlines(root) {
    const list = [];
    root.traverse(o => { if (o.isMesh && !o.userData.noOutline) list.push(o); });
    for (const o of list) { const h = new THREE.Mesh(smoothGeo(o.geometry), outlineMat); h.userData.noOutline = true; o.add(h); }
  }

  /* ---------- personagem chibi ---------- */
  function makeChar({ skin, hair, shirt, pants, shoes, buns = false, bangs = true }) {
    const root = new THREE.Group(), body = new THREE.Group();
    root.add(body);
    const ch = { root, body };
    for (const side of [-1, 1]) {   // pernas
      const leg = new THREE.Group(); leg.position.set(0.1 * side, 0.3, 0); body.add(leg);
      mesh(new THREE.CapsuleGeometry(0.075, 0.16, 6, 12), M(pants), leg, [0, -0.12, 0]);
      mesh(new THREE.SphereGeometry(0.09, 16, 12), M(shoes), leg, [0, -0.26, 0.03]).scale.set(1, 0.6, 1.35);
      ch[side < 0 ? 'legL' : 'legR'] = leg;
    }
    mesh(new THREE.CapsuleGeometry(0.19, 0.17, 8, 20), M(shirt), body, [0, 0.5, 0]).scale.set(1, 1, 0.85);
    for (const side of [-1, 1]) {   // braços: o pivô fica no ombro
      const arm = new THREE.Group(); arm.position.set(0.23 * side, 0.64, 0); body.add(arm);
      mesh(new THREE.CapsuleGeometry(0.058, 0.16, 6, 12), M(shirt), arm, [0, -0.13, 0]);
      mesh(new THREE.SphereGeometry(0.07, 16, 12), M(skin), arm, [0, -0.28, 0]);
      ch[side < 0 ? 'armL' : 'armR'] = arm;
    }
    const head = new THREE.Group(); head.position.set(0, 0.78, 0); body.add(head); ch.head = head;
    mesh(new THREE.SphereGeometry(0.33, 40, 28), M(skin), head, [0, 0.2, 0]);
    const hairM = M(hair, { roughness: 0.5 });
    const cap = mesh(new THREE.SphereGeometry(0.345, 40, 24, 0, 2 * PI, 0, PI * 0.56), hairM, head, [0, 0.21, -0.012]);
    cap.rotation.x = -0.38;
    if (bangs) for (let k = -2; k <= 2; k++) {
      const b = mesh(new THREE.SphereGeometry(0.085, 14, 10), hairM, head, [k * 0.09, 0.36 - Math.abs(k) * 0.025, 0.25 - Math.abs(k) * 0.035]);
      b.scale.set(1.1, 0.55, 0.55); b.rotation.x = 0.5;
    }
    if (buns) for (const side of [-1, 1]) mesh(new THREE.SphereGeometry(0.12, 20, 14), hairM, head, [0.22 * side, 0.47, -0.05]);
    // rosto desenhado em 2D, numa "casca" fina na frente da cabeça (troca a textura por expressão)
    const face = new THREE.Mesh(
      new THREE.SphereGeometry(0.333, 48, 32, PI / 2 - FACE_PHI / 2, FACE_PHI, FACE_T0, FACE_TH),
      new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false }));
    face.position.set(0, 0.2, 0); face.userData.noOutline = true; head.add(face);
    ch.face = face; ch.faceCache = {}; ch.faceOpts = { lash: buns };
    scene.add(root);
    return ch;
  }
  // pose: braços em radianos (x = para frente/cima, z = para os lados), cabeça, salto, giro
  function pose(ch, p, t) {
    ch.armL.rotation.set(p.aLx || 0, 0, -(p.aLz || 0.12));
    ch.armR.rotation.set(p.aRx || 0, 0, (p.aRz || 0.12));
    ch.head.rotation.set(p.hx || 0, p.hy || 0, p.hz || 0);
    ch.body.position.y = p.jump || 0;
    ch.root.position.x = p.x ?? ch.root.position.x;
    ch.root.rotation.y = p.ry || 0;
    const step = p.walk ? Math.sin(t * 14) * 0.35 * p.walk : 0;
    ch.legL.rotation.x = step; ch.legR.rotation.x = -step;
    const blink = (t % 2.7) > 2.58;   // pisca de vez em quando
    setFace(ch, p.happy ? 'happy' : blink ? 'blink' : 'open', p.oh ? 'oh' : 'smile');
  }

  const kai = makeChar({ skin: '#f6cfae', hair: '#2b2230', shirt: '#3d7fd9', pants: '#2c3550', shoes: '#f4f4f4' });
  const mia = makeChar({ skin: '#f3c6a5', hair: '#7a4a2e', shirt: '#ffc94a', pants: '#e66f8a', shoes: '#ffffff', buns: true });

  /* ---------- objetos ---------- */
  function sprite(draw, size) {
    const c = document.createElement('canvas'); c.width = c.height = 256; draw(c.getContext('2d'));
    const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true }));
    s.scale.set(size, size, 1); scene.add(s); return s;
  }
  const question = sprite(g => {
    const bub = () => { g.beginPath(); g.arc(128, 112, 92, 0, 2 * PI); g.moveTo(92, 190); g.lineTo(66, 244); g.lineTo(134, 200); };
    g.lineJoin = 'round'; g.lineWidth = 18; g.strokeStyle = INK; bub(); g.stroke();
    g.fillStyle = '#ffffff'; bub(); g.fill();
    g.fillStyle = '#3d7fd9'; g.font = '800 150px "Inter Display", "Inter", sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.lineWidth = 14; g.strokeStyle = INK; g.strokeText('?', 128, 118); g.fillText('?', 128, 118);
  }, 0.42);
  // caixa de presente com tampa que abre
  const gift = new THREE.Group(); scene.add(gift);
  mesh(new THREE.BoxGeometry(0.3, 0.24, 0.3), M('#38b39a'), gift, [0, 0.12, 0]);
  mesh(new THREE.BoxGeometry(0.06, 0.245, 0.305), M('#ffd34d'), gift, [0, 0.12, 0]);
  const lid = new THREE.Group(); lid.position.set(0, 0.24, -0.16); gift.add(lid);
  mesh(new THREE.BoxGeometry(0.33, 0.06, 0.33), M('#2fa088'), lid, [0, 0.03, 0.16]);
  mesh(new THREE.BoxGeometry(0.065, 0.065, 0.335), M('#ffd34d'), lid, [0, 0.03, 0.16]);
  for (const s of [-1, 1]) mesh(new THREE.TorusGeometry(0.05, 0.016, 8, 16), M('#ffd34d'), lid, [0.045 * s, 0.09, 0.16]).rotation.y = 0.6 * s;
  // lâmpada da ideia
  const bulb = new THREE.Group(); scene.add(bulb);
  mesh(new THREE.SphereGeometry(0.11, 24, 18), M('#ffe066', { emissive: '#ffcc33', emissiveIntensity: 1.1 }), bulb, [0, 0.06, 0]);
  mesh(new THREE.CylinderGeometry(0.05, 0.06, 0.08, 16), M('#9aa3ad', { metalness: 0.4 }), bulb, [0, -0.07, 0]);
  const rays = new THREE.Group(); bulb.add(rays);
  for (let k = 0; k < 8; k++) {
    const r = mesh(new THREE.BoxGeometry(0.02, 0.07, 0.02), M('#ffd34d', { emissive: '#ffcc33', emissiveIntensity: 0.8 }), rays);
    const a = k / 8 * 2 * PI; r.position.set(Math.cos(a) * 0.2, 0.06 + Math.sin(a) * 0.2, 0); r.rotation.z = a - PI / 2;
  }
  // papel quadrado vermelho
  const paperTex = (() => {
    const c = document.createElement('canvas'); c.width = c.height = 256; const g = c.getContext('2d');
    g.fillStyle = '#d9473a'; g.fillRect(0, 0, 256, 256);
    g.strokeStyle = INK; g.lineWidth = 22; g.strokeRect(11, 11, 234, 234);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
  })();
  const paper = mesh(new THREE.PlaneGeometry(0.34, 0.34), M('#ffffff', { map: paperTex, side: THREE.DoubleSide }), scene);
  paper.userData.noOutline = true;
  // tsuru pronto, do próprio tutorial (centralizado e reduzido)
  const crane = new THREE.Group(); scene.add(crane);
  {
    const g = stateToGroup(11, 1);
    g.traverse(o => { if (o.isMesh) { o.castShadow = true; o.material.side = THREE.FrontSide; } });
    const box = new THREE.Box3().setFromObject(g), c = box.getCenter(new THREE.Vector3());
    g.position.set(-c.x, -box.min.y, -c.z);
    crane.add(g); crane.scale.setScalar(0.38);
  }
  // corações
  const heartShape = new THREE.Shape();
  heartShape.moveTo(0, 0.25);
  heartShape.bezierCurveTo(0, 0.3, -0.05, 0.42, -0.22, 0.42);
  heartShape.bezierCurveTo(-0.48, 0.42, -0.48, 0.12, -0.48, 0.12);
  heartShape.bezierCurveTo(-0.48, -0.06, -0.26, -0.24, 0, -0.42);
  heartShape.bezierCurveTo(0.26, -0.24, 0.48, -0.06, 0.48, 0.12);
  heartShape.bezierCurveTo(0.48, 0.12, 0.48, 0.42, 0.22, 0.42);
  heartShape.bezierCurveTo(0.05, 0.42, 0, 0.3, 0, 0.25);
  const heartGeo = new THREE.ExtrudeGeometry(heartShape, { depth: 0.12, bevelEnabled: true, bevelSize: 0.05, bevelThickness: 0.05, bevelSegments: 3 });
  heartGeo.center();
  const hearts = Array.from({ length: 7 }, (_, k) => {
    const h = mesh(heartGeo, M(k % 2 ? '#ff5d7d' : '#ff8fab', { emissive: '#ff4d6d', emissiveIntensity: 0.25 }), scene);
    h.userData = { dx: (k - 3) * 0.13, delay: k * 0.12, spin: (k % 2 ? 1 : -1) * 0.8 };
    return h;
  });

  [kai.root, mia.root, gift, bulb, ...hearts].forEach(addOutlines);

  const camera = new THREE.PerspectiveCamera(38, 1, 0.05, 50);
  function frameCamera(target, dist, elev = 0.22, yaw = 0, pf = 1.55) {
    const asp = renderer.domElement.width / renderer.domElement.height;
    camera.aspect = asp; camera.updateProjectionMatrix();
    scene.background = asp < 1 ? skies.port : skies.land;
    const d = dist * (asp < 1 ? pf : 1);
    camera.position.set(target[0] + Math.sin(yaw) * d, target[1] + d * elev, target[2] + Math.cos(yaw) * d);
    camera.lookAt(target[0], target[1], target[2]);
  }
  function drawFlat() {
    const tm = renderer.toneMapping; renderer.toneMapping = THREE.NoToneMapping;
    renderer.render(scene, camera); renderer.toneMapping = tm;
  }
  const hide = (...objs) => objs.forEach(o => { o.visible = false; });
  const handPos = (ch, arm) => { ch.root.updateMatrixWorld(true); return arm.localToWorld(new THREE.Vector3(0, -0.3, 0)); };

  /* ---------- ABERTURA (5 s) ---------- */
  function intro(t) {
    hide(mia.root, crane, ...hearts);
    kai.root.visible = true;
    kai.root.position.set(0, 0, 0);
    const s = pop(t, 0.0, 0.4); kai.root.scale.setScalar(s);
    const wave = t > 0.35 && t < 0.95 ? Math.sin((t - 0.35) * 16) * 0.35 : 0;
    const p = keys(t, [
      [0.00, { aLx: 0, aLz: 0.12, aRx: 0, aRz: 0.12, hz: 0, hy: 0, jump: 0 }],
      [0.35, { aRz: 2.5, aRx: 0 }],
      [0.95, { aRz: 2.5, aRx: 0, hz: 0 }],
      [1.20, { aRx: -2.15, aRz: -0.55, hz: 0.18, aLx: 0, aLz: 0.12 }],
      [2.00, { aRx: -2.15, aRz: -0.55, hz: 0.22 }],
      [2.25, { aLx: -1.05, aLz: -0.25, aRx: -1.05, aRz: -0.25, hz: 0 }],
      [2.75, { aLx: -1.05, aLz: -0.25, aRx: -1.05, aRz: -0.25 }],
      [2.95, { aLx: -0.2, aLz: 1.25, aRx: -0.2, aRz: 1.25 }],
      [3.30, { aLx: -0.2, aLz: 1.25, aRx: -0.2, aRz: 1.25 }],
      [3.55, { aLx: 0, aLz: 2.6, aRx: 0, aRz: 2.6 }],
      [3.95, { aLx: 0, aLz: 2.6, aRx: 0, aRz: 2.6 }],
      [4.25, { aLx: -1.15, aLz: -0.22, aRx: -1.15, aRz: -0.22 }],
    ]);
    p.aRz += wave;
    p.hy = t > 2.75 && t < 3.3 ? Math.sin((t - 2.75) * 18) * 0.3 : 0;    // balança a cabeça: "não sei"
    p.jump = hop(t, 3.4, 0.45, 0.25);
    p.oh = t > 2.75 && t < 3.3;
    p.happy = t > 3.5;
    pose(kai, p, t);

    question.visible = t > 1.0 && t < 2.15;
    question.scale.setScalar(0.42 * pop(t, 1.0, 0.3));
    question.position.set(0.42, 1.55 + Math.sin(t * 4) * 0.02, 0.1);

    const gs = t < 2.05 || t > 3.05 ? 0 : t < 2.85 ? pop(t, 2.05, 0.3) : 1 - seg(t, 2.85, 3.05);
    gift.visible = gs > 0.001; gift.scale.setScalar(Math.max(0.0001, gs));
    gift.position.set(0, 0.36 + (t > 2.85 ? -seg(t, 2.85, 3.05) * 0.2 : 0), 0.33);
    lid.rotation.x = -seg(t, 2.35, 2.6) * 1.9;

    bulb.visible = t > 3.3;
    bulb.scale.setScalar(pop(t, 3.3, 0.35)); bulb.position.set(0, 1.62 + p.jump, 0);
    rays.rotation.z = t * 1.5; rays.scale.setScalar(1 + Math.sin(t * 12) * 0.08);

    paper.visible = t > 4.0;
    const ps = pop(t, 4.0, 0.35);
    paper.scale.setScalar(ps);
    paper.position.set(0, 0.47, 0.38); paper.rotation.set(-0.25, 0, Math.sin(t * 3) * 0.05);
    hide(crane);

    // câmera: plano médio, aproxima no papel no fim
    const z = seg(t, 4.3, 5.0);
    const tgt = [0, lerp(1.0, 0.5, z), lerp(0, 0.38, z)];
    frameCamera(tgt, lerp(3.6, 0.75, z * z), lerp(0.1, 0.15, z), Math.sin(t * 0.6) * 0.12, lerp(1.2, 1.55, z));
    drawFlat();
  }

  /* ---------- FINAL (6,5 s) ---------- */
  function outro(t) {
    kai.root.visible = mia.root.visible = true;
    kai.root.scale.setScalar(1); mia.root.scale.setScalar(1);
    hide(question, gift, bulb, paper);
    const kp = keys(t, [
      [0.0, { x: -0.62, ry: 0.35, aLx: -1.1, aLz: -0.25, aRx: -1.1, aRz: -0.25 }],
      [1.0, { x: -0.62, ry: 0.35, aLx: -1.1, aLz: -0.25, aRx: -1.1, aRz: -0.25 }],
      [1.7, { x: -0.32, ry: 0.95, aLx: -1.9, aLz: -0.15, aRx: -1.9, aRz: -0.15 }],
      [2.5, { x: -0.3, ry: 1.0, aLx: -2.5, aLz: -0.1, aRx: -2.5, aRz: -0.1 }],
      [3.0, { x: -0.36, ry: 0.8, aLx: -0.3, aLz: 0.15, aRx: -0.3, aRz: 0.15 }],
      [4.3, { x: -0.55, ry: 0.35, aLx: 0, aLz: 0.15, aRx: 0, aRz: 0.15 }],
      [4.7, { x: -0.55, ry: 0.1, aLx: 0, aLz: 0.15, aRx: 0, aRz: 2.5 }],
      [6.5, { x: -0.55, ry: 0.1, aLx: 0, aLz: 0.15, aRx: 0, aRz: 2.5 }],
    ]);
    kp.walk = t > 1.0 && t < 1.7 ? 1 : 0;
    kp.jump = hop(t, 0.3, 0.4, 0.15) + hop(t, 3.3, 0.4, 0.12);
    if (t > 4.7) kp.aRz += Math.sin((t - 4.7) * 14) * 0.35;
    kp.happy = t > 3.0;
    pose(kai, kp, t);

    const mp = keys(t, [
      [0.0, { x: 0.58, ry: -0.35, aLx: 0, aLz: 0.12, aRx: 0, aRz: 0.12, hx: 0 }],
      [1.6, { x: 0.58, ry: -0.45, hx: -0.05 }],
      [2.6, { x: 0.58, ry: -0.5, hx: 0.08 }],
      [3.1, { x: 0.58, ry: -0.35, aLx: -0.4, aLz: 0.9, aRx: -0.4, aRz: 0.9, hx: 0 }],
      [4.3, { x: 0.58, ry: -0.3, aLx: -0.4, aLz: 0.9, aRx: -0.4, aRz: 0.9 }],
      [4.7, { x: 0.58, ry: -0.1, aLx: 0, aLz: 2.5, aRx: 0, aRz: 0.15 }],
      [6.5, { x: 0.58, ry: -0.1, aLx: 0, aLz: 2.5, aRx: 0, aRz: 0.15 }],
    ]);
    if (t > 4.7) mp.aLz += Math.sin((t - 4.7) * 14 + 1) * 0.35;
    mp.jump = hop(t, 3.05, 0.38, 0.18) + hop(t, 3.5, 0.38, 0.14);
    mp.happy = t > 2.9; mp.oh = t > 2.55 && t < 2.9;
    pose(mia, mp, t);

    // o tsuru vai das mãos do Kai para a cabeça da Mia, num arco
    crane.visible = true;
    const hands = handPos(kai, kai.armL).add(handPos(kai, kai.armR)).multiplyScalar(0.5);
    mia.root.updateMatrixWorld(true);
    const headTop = mia.head.localToWorld(new THREE.Vector3(0, 0.5, 0));
    const k = seg(t, 1.2, 2.6), bounce = hop(t, 2.6, 0.25, 0.04);
    const pos = hands.clone().add(new THREE.Vector3(0, 0.04, 0)).lerp(headTop, k);
    pos.y += Math.sin(k * PI) * 0.25 + bounce;
    crane.position.copy(pos);
    crane.rotation.set(0, lerp(0.6, -0.9, k), 0);

    // corações subindo
    hearts.forEach(h => {
      const u = clamp((t - 3.0 - h.userData.delay) / 1.6);
      h.visible = u > 0 && u < 1;
      h.position.set(0.58 + h.userData.dx, 1.25 + u * 0.9, 0.15);
      h.rotation.set(0, Math.sin(t * 3 + h.userData.dx * 10) * 0.6, h.userData.spin * 0.3);
      h.scale.setScalar(0.18 * Math.sin(u * PI) + 0.0001);
    });

    frameCamera([0, 1.0, 0], lerp(3.9, 3.6, seg(t, 0, 6.5)), 0.1, Math.sin(t * 0.5) * 0.12, 1.4);
    drawFlat();
  }

  stopLoop();
  window.cenas = {
    durations: { intro: 5.0, outro: 6.5 },
    render(name, t) { (name === 'intro' ? intro : outro)(t); },
  };
})();
