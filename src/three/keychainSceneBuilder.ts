import * as THREE from 'three';
import {
  EnclosureButtonAccent,
  EnclosureDesign,
  EnclosureFinish,
  EnclosureMount,
  EnclosureSilhouette,
} from '../types/charm';
import { BUTTON_ACCENT_META, ENCLOSURE_FINISHES } from '../utils/enclosurePresets';

export interface KeychainAssembly {
  root: THREE.Group;
  layers: {
    topBezel: THREE.Group;
    oled: THREE.Group;
    pcb: THREE.Group;
    battery: THREE.Group;
    bottomShell: THREE.Group;
  };
  mountGroup: THREE.Group;
  sw1ButtonMesh: THREE.Mesh;
  sw1RestX: number;
  ledMesh: THREE.Mesh;
  ledMat: THREE.MeshStandardMaterial;
  screwsGroup: THREE.Group;
  engravingMesh: THREE.Mesh;
  engravingCanvas: HTMLCanvasElement;
  engravingTexture: THREE.CanvasTexture;
  engravingMat: THREE.MeshBasicMaterial;
  oledScreenMat: THREE.MeshStandardMaterial;
  glassMat: THREE.MeshPhysicalMaterial;
  shellMat: THREE.MeshPhysicalMaterial;
  sw1Mat: THREE.MeshPhysicalMaterial;
  topBezelMesh: THREE.Mesh;
  bottomShellMesh: THREE.Mesh;
  silhouette: EnclosureSilhouette;
}

const SHELL_W = 4.32;
const SHELL_H = 2.48;
const SCREEN_HOLE_W = 3.36;
const SCREEN_HOLE_H = 1.72;

const FINISH_3D_PARAMS: Record<
  EnclosureFinish,
  {
    color: number;
    metalness: number;
    roughness: number;
    clearcoat: number;
    clearcoatRoughness: number;
    transparent: boolean;
    opacity: number;
    engravingColor: string;
    emissive?: number;
  }
> = {
  'matte-black': {
    color: 0x1b1c20,
    metalness: 0.72,
    roughness: 0.42,
    clearcoat: 0.15,
    clearcoatRoughness: 0.4,
    transparent: false,
    opacity: 1,
    engravingColor: '#d4d4d8',
  },
  'brushed-alu': {
    color: 0xd4d7dd,
    metalness: 0.9,
    roughness: 0.28,
    clearcoat: 0.2,
    clearcoatRoughness: 0.3,
    transparent: false,
    opacity: 1,
    engravingColor: '#27272a',
  },
  'clear-dev': {
    color: 0x0f3222,
    metalness: 0.1,
    roughness: 0.18,
    clearcoat: 0.9,
    clearcoatRoughness: 0.12,
    transparent: true,
    opacity: 0.56,
    engravingColor: '#facc15',
    emissive: 0x051a0f,
  },
  'frosted-clear': {
    color: 0xd1d7dd,
    metalness: 0.03,
    roughness: 0.45,
    clearcoat: 0.5,
    clearcoatRoughness: 0.25,
    transparent: true,
    opacity: 0.69,
    engravingColor: '#27272a',
  },
  terracotta: {
    color: 0xe85a20,
    metalness: 0.22,
    roughness: 0.48,
    clearcoat: 0.12,
    clearcoatRoughness: 0.5,
    transparent: false,
    opacity: 1,
    engravingColor: '#fff7ed',
  },
  cobalt: {
    color: 0x0c4a6e,
    metalness: 0.78,
    roughness: 0.34,
    clearcoat: 0.25,
    clearcoatRoughness: 0.25,
    transparent: false,
    opacity: 1,
    engravingColor: '#e0f2fe',
  },
};

const BUTTON_3D_COLORS: Record<
  EnclosureButtonAccent,
  { color: number; metalness: number; roughness: number }
> = {
  orange: { color: 0xea580c, metalness: 0.35, roughness: 0.36 },
  brass: { color: 0xd99b26, metalness: 0.92, roughness: 0.24 },
  silver: { color: 0xd8dce3, metalness: 0.92, roughness: 0.2 },
  stealth: { color: 0x27272a, metalness: 0.65, roughness: 0.44 },
};

function createOutlinePath(w: number, h: number, silhouette: EnclosureSilhouette): THREE.Shape {
  const hw = w / 2;
  const hh = h / 2;
  const shape = new THREE.Shape();

  if (silhouette === 'chamfered') {
    const cut = 0.28;
    shape.moveTo(-hw + cut, -hh);
    shape.lineTo(hw - cut, -hh);
    shape.lineTo(hw, -hh + cut);
    shape.lineTo(hw, hh - cut);
    shape.lineTo(hw - cut, hh);
    shape.lineTo(-hw + cut, hh);
    shape.lineTo(-hw, hh - cut);
    shape.lineTo(-hw, -hh + cut);
    shape.closePath();
    return shape;
  }

  const r = silhouette === 'pill' ? Math.min(hw, hh) * 0.86 : 0.36;
  shape.moveTo(-hw + r, -hh);
  shape.lineTo(hw - r, -hh);
  shape.absarc(hw - r, -hh + r, r, -Math.PI / 2, 0, false);
  shape.lineTo(hw, hh - r);
  shape.absarc(hw - r, hh - r, r, 0, Math.PI / 2, false);
  shape.lineTo(-hw + r, hh);
  shape.absarc(-hw + r, hh - r, r, Math.PI / 2, Math.PI, false);
  shape.lineTo(-hw, -hh + r);
  shape.absarc(-hw + r, -hh + r, r, Math.PI, Math.PI * 1.5, false);
  shape.closePath();
  return shape;
}

function createRoundedHolePath(w: number, h: number, r: number): THREE.Path {
  const hw = w / 2;
  const hh = h / 2;
  const path = new THREE.Path();
  path.moveTo(-hw + r, -hh);
  path.lineTo(-hw, -hh + r);
  path.lineTo(-hw, hh - r);
  path.absarc(-hw + r, hh - r, r, Math.PI, Math.PI / 2, true);
  path.lineTo(hw - r, hh);
  path.absarc(hw - r, hh - r, r, Math.PI / 2, 0, true);
  path.lineTo(hw, -hh + r);
  path.absarc(hw - r, -hh + r, r, 0, -Math.PI / 2, true);
  path.lineTo(-hw + r, -hh);
  path.closePath();
  return path;
}

function createTopBezelGeometry(silhouette: EnclosureSilhouette): THREE.ExtrudeGeometry {
  const outer = createOutlinePath(SHELL_W, SHELL_H, silhouette);
  outer.holes.push(createRoundedHolePath(SCREEN_HOLE_W, SCREEN_HOLE_H, 0.1));
  const geom = new THREE.ExtrudeGeometry(outer, {
    depth: 0.18,
    bevelEnabled: true,
    bevelThickness: 0.045,
    bevelSize: 0.04,
    bevelSegments: 4,
    curveSegments: 24,
  });
  geom.translate(0, 0, -0.09);
  geom.computeVertexNormals();
  return geom;
}

function createBottomShellGeometry(silhouette: EnclosureSilhouette): THREE.ExtrudeGeometry {
  const outer = createOutlinePath(SHELL_W, SHELL_H, silhouette);
  const geom = new THREE.ExtrudeGeometry(outer, {
    depth: 0.34,
    bevelEnabled: true,
    bevelThickness: 0.055,
    bevelSize: 0.045,
    bevelSegments: 4,
    curveSegments: 24,
  });
  geom.translate(0, 0, -0.17);
  geom.computeVertexNormals();
  return geom;
}

function createSilkscreenTexture(
  title: string,
  subtitle: string,
  bg: string,
  fg: string,
  accent: string,
  anisotropy = 4
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, 256, 256);

    ctx.strokeStyle = accent;
    ctx.lineWidth = 5;
    ctx.strokeRect(10, 10, 236, 236);

    ctx.fillStyle = fg;
    ctx.font = 'bold 34px "IBM Plex Mono", monospace';
    ctx.textAlign = 'center';
    ctx.fillText(title, 128, 122);

    ctx.fillStyle = accent;
    ctx.font = '600 22px "IBM Plex Mono", monospace';
    ctx.fillText(subtitle, 128, 162);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = anisotropy;
  tex.needsUpdate = true;
  return tex;
}

function createContactShadowTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createRadialGradient(128, 128, 12, 128, 128, 122);
    grad.addColorStop(0, 'rgba(9, 9, 11, 0.28)');
    grad.addColorStop(0.55, 'rgba(9, 9, 11, 0.10)');
    grad.addColorStop(1, 'rgba(9, 9, 11, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 256, 256);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

export function createGroundFloorGroup(): THREE.Group {
  const group = new THREE.Group();

  const shadowReceive = new THREE.Mesh(
    new THREE.PlaneGeometry(24, 24),
    new THREE.ShadowMaterial({ opacity: 0.16 })
  );
  shadowReceive.rotation.x = -Math.PI / 2;
  shadowReceive.position.y = -2.06;
  shadowReceive.receiveShadow = true;
  group.add(shadowReceive);

  const contactMat = new THREE.MeshBasicMaterial({
    map: createContactShadowTexture(),
    transparent: true,
    depthWrite: false,
    opacity: 0.72,
  });
  const contactPlane = new THREE.Mesh(new THREE.PlaneGeometry(6.8, 3.6), contactMat);
  contactPlane.rotation.x = -Math.PI / 2;
  contactPlane.position.y = -2.05;
  group.add(contactPlane);

  return group;
}

export function buildKeychainAssembly(
  initialEnclosure: EnclosureDesign,
  oledTexture: THREE.CanvasTexture,
  isSoftwareGl: boolean,
  maxAnisotropy = 4
): KeychainAssembly {
  const root = new THREE.Group();

  const finishParams = FINISH_3D_PARAMS[initialEnclosure.finish];
  const shellMat = new THREE.MeshPhysicalMaterial({
    color: finishParams.color,
    metalness: finishParams.metalness,
    roughness: finishParams.roughness,
    clearcoat: finishParams.clearcoat,
    clearcoatRoughness: finishParams.clearcoatRoughness,
    transparent: finishParams.transparent,
    opacity: finishParams.opacity,
    emissive: finishParams.emissive ?? 0x000000,
    depthWrite: !finishParams.transparent,
  });

  const btnParams = BUTTON_3D_COLORS[initialEnclosure.buttonAccent];
  const sw1Mat = new THREE.MeshPhysicalMaterial({
    color: btnParams.color,
    metalness: btnParams.metalness,
    roughness: btnParams.roughness,
    clearcoat: 0.3,
  });

  const steelMat = new THREE.MeshStandardMaterial({
    color: 0xd4d8df,
    metalness: 0.94,
    roughness: 0.22,
  });

  const goldMat = new THREE.MeshStandardMaterial({
    color: 0xe6bb45,
    metalness: 0.92,
    roughness: 0.22,
  });

  const pcbMaskMat = new THREE.MeshStandardMaterial({
    color: 0x0b3622,
    metalness: 0.08,
    roughness: 0.56,
  });

  const darkSiliconMat = new THREE.MeshStandardMaterial({
    color: 0x16181f,
    metalness: 0.25,
    roughness: 0.45,
  });

  // ----------------------------------------------------
  // LAYER 5: Bottom Unibody Shell + Steel Keyring Mount
  // ----------------------------------------------------
  const bottomShellGroup = new THREE.Group();
  const bottomShellMesh = new THREE.Mesh(
    createBottomShellGeometry(initialEnclosure.silhouette),
    shellMat
  );
  bottomShellMesh.castShadow = true;
  bottomShellMesh.receiveShadow = true;
  bottomShellGroup.add(bottomShellMesh);

  // Dark recessed pocket inside shell (visible when exploded or clear-dev)
  const pocketMesh = new THREE.Mesh(
    new THREE.BoxGeometry(3.86, 2.04, 0.14),
    new THREE.MeshStandardMaterial({ color: 0x0c0e12, roughness: 0.72, metalness: 0.2 })
  );
  pocketMesh.position.set(0, 0, 0.11);
  bottomShellGroup.add(pocketMesh);

  // Back badge plate
  const backBadgeTex = createSilkscreenTexture(
    'SUPA PIXEL',
    'REV 1.2 · OLED',
    '#141519',
    '#f4f4f5',
    '#ea580c',
    maxAnisotropy
  );
  const backBadge = new THREE.Mesh(
    new THREE.PlaneGeometry(1.4, 0.78),
    new THREE.MeshStandardMaterial({
      map: backBadgeTex,
      roughness: 0.5,
      metalness: 0.3,
      polygonOffset: true,
      polygonOffsetFactor: -1,
    })
  );
  backBadge.rotation.y = Math.PI;
  backBadge.position.set(0, 0, -0.23);
  bottomShellGroup.add(backBadge);

  // Dynamic Keyring Mount Assembly (Lanyard Lug + Swivel Collar + Split-Ring)
  const mountGroup = new THREE.Group();
  const lugMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.21, 0.26, 24), steelMat);
  lugMesh.rotation.z = Math.PI / 2;
  lugMesh.position.set(0, 0, 0);
  lugMesh.castShadow = true;
  mountGroup.add(lugMesh);

  const collarMesh = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.36, 0.24), steelMat);
  collarMesh.position.set(0, 0.24, 0);
  collarMesh.castShadow = true;
  mountGroup.add(collarMesh);

  const splitRingOuter = new THREE.Mesh(
    new THREE.TorusGeometry(0.46, 0.056, 18, 56),
    steelMat
  );
  splitRingOuter.position.set(0, 0.84, 0);
  splitRingOuter.castShadow = true;
  mountGroup.add(splitRingOuter);

  const splitRingInner = new THREE.Mesh(
    new THREE.TorusGeometry(0.43, 0.025, 12, 48, Math.PI * 1.45),
    new THREE.MeshStandardMaterial({ color: 0x71717a, metalness: 0.88, roughness: 0.35 })
  );
  splitRingInner.position.set(0, 0.84, 0.026);
  splitRingInner.rotation.z = 0.4;
  mountGroup.add(splitRingInner);

  bottomShellGroup.add(mountGroup);
  root.add(bottomShellGroup);

  // ----------------------------------------------------
  // LAYER 4: 3.7V 120mAh Rechargeable LiPo Battery
  // ----------------------------------------------------
  const batteryGroup = new THREE.Group();
  const lipoTex = createSilkscreenTexture(
    '3.7V 120mAh',
    'LiPo 401525',
    '#cfd4dc',
    '#27272a',
    '#d97706',
    maxAnisotropy
  );
  const lipoBody = new THREE.Mesh(
    new THREE.BoxGeometry(2.36, 1.34, 0.16),
    new THREE.MeshStandardMaterial({
      map: lipoTex,
      metalness: 0.72,
      roughness: 0.34,
    })
  );
  lipoBody.castShadow = true;
  batteryGroup.add(lipoBody);

  const kaptonMat = new THREE.MeshStandardMaterial({
    color: 0xeab308,
    roughness: 0.32,
    metalness: 0.1,
    transparent: true,
    opacity: 0.92,
  });
  const kaptonBand = new THREE.Mesh(new THREE.BoxGeometry(0.24, 1.36, 0.175), kaptonMat);
  kaptonBand.position.set(-1.04, 0, 0);
  batteryGroup.add(kaptonBand);

  const redLead = new THREE.Mesh(
    new THREE.CylinderGeometry(0.022, 0.022, 0.36, 8),
    new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.5 })
  );
  redLead.rotation.z = Math.PI / 2;
  redLead.position.set(-1.32, 0.22, 0);
  batteryGroup.add(redLead);

  const blkLead = new THREE.Mesh(
    new THREE.CylinderGeometry(0.022, 0.022, 0.36, 8),
    darkSiliconMat
  );
  blkLead.rotation.z = Math.PI / 2;
  blkLead.position.set(-1.32, -0.22, 0);
  batteryGroup.add(blkLead);
  root.add(batteryGroup);

  // ----------------------------------------------------
  // LAYER 3: Custom FR-4 PCB + ESP32-C3 + USB-C + SW1 + PAD1
  // ----------------------------------------------------
  const pcbGroup = new THREE.Group();
  const pcbBoard = new THREE.Mesh(new THREE.BoxGeometry(3.84, 2.02, 0.075), pcbMaskMat);
  pcbBoard.castShadow = true;
  pcbBoard.receiveShadow = true;
  pcbGroup.add(pcbBoard);

  // ENIG Gold Perimeter Rails & Traces
  const topTrace = new THREE.Mesh(new THREE.BoxGeometry(2.8, 0.03, 0.082), goldMat);
  topTrace.position.set(-0.2, 0.78, 0);
  pcbGroup.add(topTrace);

  const sdaTrace = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.024, 0.082), goldMat);
  sdaTrace.position.set(-0.1, 0.28, 0);
  pcbGroup.add(sdaTrace);

  const sclTrace = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.024, 0.082), goldMat);
  sclTrace.position.set(-0.1, 0.12, 0);
  pcbGroup.add(sclTrace);

  // U1 ESP32-C3-FN4 Microcontroller + Shield Can
  const mcuBase = new THREE.Mesh(new THREE.BoxGeometry(0.84, 0.84, 0.04), darkSiliconMat);
  mcuBase.position.set(-0.98, 0.22, 0.055);
  pcbGroup.add(mcuBase);

  const mcuTex = createSilkscreenTexture(
    'ESP32',
    'C3-FN4',
    '#c5cad3',
    '#18181b',
    '#52525b',
    maxAnisotropy
  );
  const mcuCan = new THREE.Mesh(
    new THREE.BoxGeometry(0.7, 0.7, 0.11),
    new THREE.MeshStandardMaterial({
      map: mcuTex,
      metalness: 0.88,
      roughness: 0.28,
    })
  );
  mcuCan.position.set(-0.98, 0.22, 0.11);
  mcuCan.castShadow = true;
  pcbGroup.add(mcuCan);

  // J1 USB-C Stainless Steel Port (Left Edge)
  const usbcOuter = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.58, 0.2), steelMat);
  usbcOuter.position.set(-1.98, 0, 0.02);
  usbcOuter.castShadow = true;
  pcbGroup.add(usbcOuter);

  const usbcSlot = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.44, 0.1), darkSiliconMat);
  usbcSlot.position.set(-2.16, 0, 0.02);
  pcbGroup.add(usbcSlot);

  // U3 TP4054 Charger IC & 3.3V LDO
  const tp4054 = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.22, 0.08), darkSiliconMat);
  tp4054.position.set(-1.38, -0.48, 0.075);
  pcbGroup.add(tp4054);

  const ldoChip = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.22, 0.08), darkSiliconMat);
  ldoChip.position.set(-0.88, -0.52, 0.075);
  pcbGroup.add(ldoChip);

  // LED1 Tactile Pulse Indicator
  const ledMat = new THREE.MeshStandardMaterial({
    color: 0xf97316,
    emissive: 0xea580c,
    emissiveIntensity: 0.25,
    roughness: 0.3,
  });
  const ledMesh = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.1, 0.07), ledMat);
  ledMesh.position.set(0.55, 0.72, 0.07);
  pcbGroup.add(ledMesh);

  // PAD1 Gold Capacitive Touch Electrode (Interactive -> WAKE burst)
  const padMesh = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.28, 0.03), goldMat);
  padMesh.position.set(1.22, 0.72, 0.052);
  padMesh.userData.interactiveAction = 'wake';
  pcbGroup.add(padMesh);

  // SW1 Side Tactile Micro-Switch Housing + User-Accented Plunger (Interactive -> Toggle Anim)
  const sw1Housing = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.44, 0.16), steelMat);
  sw1Housing.position.set(1.88, 0, 0.02);
  pcbGroup.add(sw1Housing);

  const sw1RestX = 2.16;
  const sw1ButtonMesh = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.48, 0.2), sw1Mat);
  sw1ButtonMesh.position.set(sw1RestX, 0, 0.02);
  sw1ButtonMesh.castShadow = true;
  sw1ButtonMesh.userData.interactiveAction = 'toggle';
  pcbGroup.add(sw1ButtonMesh);

  root.add(pcbGroup);

  // ----------------------------------------------------
  // LAYER 2: 0.96" 128x64 Monochrome OLED + FPC Ribbon
  // ----------------------------------------------------
  const oledGroup = new THREE.Group();
  const oledCarrier = new THREE.Mesh(new THREE.BoxGeometry(3.4, 1.74, 0.05), darkSiliconMat);
  oledCarrier.castShadow = true;
  oledGroup.add(oledCarrier);

  const oledScreenMat = new THREE.MeshStandardMaterial({
    map: oledTexture,
    emissive: 0x9ff3ff,
    emissiveMap: oledTexture,
    emissiveIntensity: 1.15,
    roughness: 0.18,
    metalness: 0.05,
  });

  const oledPlane = new THREE.Mesh(new THREE.PlaneGeometry(3.2, 1.6), oledScreenMat);
  oledPlane.position.set(0, 0, 0.028);
  oledPlane.userData.interactiveAction = 'toggle';
  oledGroup.add(oledPlane);

  // Orange Kapton FPC Ribbon folding under display
  const fpcRibbon = new THREE.Mesh(
    new THREE.BoxGeometry(0.95, 0.34, 0.025),
    new THREE.MeshStandardMaterial({ color: 0xd97706, roughness: 0.35, metalness: 0.25 })
  );
  fpcRibbon.position.set(0, -0.96, -0.02);
  fpcRibbon.rotation.x = 0.45;
  oledGroup.add(fpcRibbon);
  root.add(oledGroup);

  // ----------------------------------------------------
  // LAYER 1: CNC Top Bezel + Smoked Glass + Screws + Engraving
  // ----------------------------------------------------
  const topBezelGroup = new THREE.Group();
  const topBezelMesh = new THREE.Mesh(
    createTopBezelGeometry(initialEnclosure.silhouette),
    shellMat
  );
  topBezelMesh.castShadow = true;
  topBezelMesh.receiveShadow = true;
  topBezelGroup.add(topBezelMesh);

  // Smoked Optical Glass Window Lens (depthWrite: false, zero transmission on software GL)
  const glassMat = new THREE.MeshPhysicalMaterial({
    color: 0x050910,
    transparent: true,
    opacity: isSoftwareGl ? 0.18 : 0.22,
    roughness: 0.08,
    metalness: 0.05,
    clearcoat: 1.0,
    clearcoatRoughness: 0.06,
    transmission: 0,
    depthWrite: false,
  });
  const glassLens = new THREE.Mesh(
    new THREE.PlaneGeometry(SCREEN_HOLE_W - 0.02, SCREEN_HOLE_H - 0.02),
    glassMat
  );
  glassLens.position.set(0, 0, 0.09);
  glassLens.renderOrder = 3;
  glassLens.userData.interactiveAction = 'toggle';
  topBezelGroup.add(glassLens);

  // 4 Corner M1.4 Torx Micro Screws
  const screwsGroup = new THREE.Group();
  const screwMat = new THREE.MeshStandardMaterial({
    color: 0x52525b,
    metalness: 0.88,
    roughness: 0.3,
  });
  const screwSlotMat = new THREE.MeshStandardMaterial({
    color: 0x18181b,
    roughness: 0.7,
  });

  const screwOffsets: Array<[number, number]> = [
    [-1.84, 0.98],
    [1.84, 0.98],
    [-1.84, -0.98],
    [1.84, -0.98],
  ];
  for (const [sx, sy] of screwOffsets) {
    const screwAssembly = new THREE.Group();
    const head = new THREE.Mesh(new THREE.CylinderGeometry(0.068, 0.068, 0.04, 16), screwMat);
    head.rotation.x = Math.PI / 2;
    screwAssembly.add(head);

    const slot = new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.022, 0.046), screwSlotMat);
    screwAssembly.add(slot);
    screwAssembly.position.set(sx, sy, 0.13);
    screwsGroup.add(screwAssembly);
  }
  topBezelGroup.add(screwsGroup);

  // Lower Front Laser Engraving Plate
  const engravingCanvas = document.createElement('canvas');
  engravingCanvas.width = 512;
  engravingCanvas.height = 96;
  const engravingTexture = new THREE.CanvasTexture(engravingCanvas);
  engravingTexture.colorSpace = THREE.SRGBColorSpace;
  engravingTexture.anisotropy = maxAnisotropy;
  const engravingMat = new THREE.MeshBasicMaterial({
    map: engravingTexture,
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
  });
  const engravingMesh = new THREE.Mesh(new THREE.PlaneGeometry(2.2, 0.36), engravingMat);
  engravingMesh.position.set(0, -1.03, 0.145);
  engravingMesh.renderOrder = 4;
  topBezelGroup.add(engravingMesh);

  root.add(topBezelGroup);

  const assembly: KeychainAssembly = {
    root,
    layers: {
      topBezel: topBezelGroup,
      oled: oledGroup,
      pcb: pcbGroup,
      battery: batteryGroup,
      bottomShell: bottomShellGroup,
    },
    mountGroup,
    sw1ButtonMesh,
    sw1RestX,
    ledMesh,
    ledMat,
    screwsGroup,
    engravingMesh,
    engravingCanvas,
    engravingTexture,
    engravingMat,
    oledScreenMat,
    glassMat,
    shellMat,
    sw1Mat,
    topBezelMesh,
    bottomShellMesh,
    silhouette: initialEnclosure.silhouette,
  };

  syncAssemblyWithEnclosure(assembly, initialEnclosure);
  return assembly;
}

function updateMountTransform(mountGroup: THREE.Group, mount: EnclosureMount) {
  if (mount === 'top-loop') {
    mountGroup.position.set(0, SHELL_H / 2 + 0.08, -0.02);
    mountGroup.rotation.set(0, 0, 0);
  } else if (mount === 'corner-eyelet') {
    mountGroup.position.set(-SHELL_W / 2 + 0.32, SHELL_H / 2 - 0.06, -0.02);
    mountGroup.rotation.set(0, 0, 0.62);
  } else {
    mountGroup.position.set(-SHELL_W / 2 - 0.08, 0, -0.02);
    mountGroup.rotation.set(0, 0, Math.PI / 2);
  }
}

export function syncAssemblyWithEnclosure(
  assembly: KeychainAssembly,
  enclosure: EnclosureDesign
): void {
  // 1. Rebuild extruded silhouette shells only if silhouette actually changed
  if (assembly.silhouette !== enclosure.silhouette) {
    assembly.topBezelMesh.geometry.dispose();
    assembly.bottomShellMesh.geometry.dispose();
    assembly.topBezelMesh.geometry = createTopBezelGeometry(enclosure.silhouette);
    assembly.bottomShellMesh.geometry = createBottomShellGeometry(enclosure.silhouette);
    assembly.silhouette = enclosure.silhouette;
  }

  // 2. Shell Finish Material
  const fp = FINISH_3D_PARAMS[enclosure.finish] ?? FINISH_3D_PARAMS['matte-black'];
  assembly.shellMat.color.setHex(fp.color);
  assembly.shellMat.metalness = fp.metalness;
  assembly.shellMat.roughness = fp.roughness;
  assembly.shellMat.clearcoat = fp.clearcoat;
  assembly.shellMat.clearcoatRoughness = fp.clearcoatRoughness;
  assembly.shellMat.transparent = fp.transparent;
  assembly.shellMat.opacity = fp.opacity;
  assembly.shellMat.depthWrite = !fp.transparent;
  assembly.shellMat.emissive.setHex(fp.emissive ?? 0x000000);
  assembly.shellMat.needsUpdate = true;

  // 3. Button Accent Material
  const bp = BUTTON_3D_COLORS[enclosure.buttonAccent] ?? BUTTON_3D_COLORS.orange;
  assembly.sw1Mat.color.setHex(bp.color);
  assembly.sw1Mat.metalness = bp.metalness;
  assembly.sw1Mat.roughness = bp.roughness;
  assembly.sw1Mat.needsUpdate = true;

  // 4. Mount position
  updateMountTransform(assembly.mountGroup, enclosure.lanyardMount);

  // 5. Screws visibility + corner tuck for pill shape
  assembly.screwsGroup.visible = enclosure.showScrews;
  const insetX = enclosure.silhouette === 'pill' ? 1.54 : 1.84;
  const insetY = enclosure.silhouette === 'pill' ? 0.88 : 0.98;
  const signs: Array<[number, number]> = [
    [-1, 1],
    [1, 1],
    [-1, -1],
    [1, -1],
  ];
  assembly.screwsGroup.children.forEach((child, idx) => {
    const [sx, sy] = signs[idx] ?? [1, 1];
    child.position.set(sx * insetX, sy * insetY, 0.13);
  });

  // 6. Engraving CanvasTexture
  const cleanEngraving = enclosure.engraving.trim().toUpperCase().slice(0, 14);
  if (!cleanEngraving) {
    assembly.engravingMesh.visible = false;
  } else {
    assembly.engravingMesh.visible = true;
    const ctx = assembly.engravingCanvas.getContext('2d');
    if (ctx) {
      ctx.clearRect(0, 0, assembly.engravingCanvas.width, assembly.engravingCanvas.height);
      ctx.fillStyle = fp.engravingColor;
      ctx.font = '600 42px "IBM Plex Mono", monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(cleanEngraving, assembly.engravingCanvas.width / 2, assembly.engravingCanvas.height / 2);
      assembly.engravingTexture.needsUpdate = true;
    }
  }
}

export function applyExplodeLayout(assembly: KeychainAssembly, explode01: number): void {
  // Smooth multi-layer hardware stack offset along Z (+ front-to-back fan)
  const e = Math.max(0, Math.min(1, explode01));
  assembly.layers.topBezel.position.z = 0.24 + e * 1.35;
  assembly.layers.oled.position.z = 0.14 + e * 0.65;
  assembly.layers.pcb.position.z = 0.01 + e * 0.0;
  assembly.layers.battery.position.z = -0.13 - e * 0.65;
  assembly.layers.bottomShell.position.z = -0.27 - e * 1.35;

  // Subtle tilt of outer mount when exploded to keep balanced studio silhouette
  const finishInfo = ENCLOSURE_FINISHES;
  void finishInfo;
  void BUTTON_ACCENT_META;
}

export function disposeObject3D(obj: THREE.Object3D): void {
  obj.traverse((child) => {
    if (child instanceof THREE.Mesh) {
      child.geometry?.dispose();
      const mats = Array.isArray(child.material) ? child.material : [child.material];
      for (const mat of mats) {
        if (!mat) continue;
        for (const key of Object.keys(mat)) {
          const val = (mat as unknown as Record<string, unknown>)[key];
          if (val && typeof val === 'object' && 'isTexture' in val) {
            (val as THREE.Texture).dispose();
          }
        }
        mat.dispose();
      }
    }
  });
}
