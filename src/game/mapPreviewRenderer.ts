import { useEffect, useSyncExternalStore } from 'react';
import * as THREE from 'three';
import {
  createArchitecturalPanelTextures,
  createBaseplateSurfaceTextures,
  createCartoonSkyEnvironment,
  createCityBuildingFacadeTextures,
  createCityGroundTextures,
  createGroundAoDecalTexture,
  createStylizedOceanMaterial,
  createStylizedSkyDomeMaterial,
} from './cartoonEnvironment';
import {
  CITY_MAP_BUILDINGS,
  CITY_MAP_HALF_INNER,
  CITY_MAP_HALF_OUTER,
  CITY_MAP_PLAZA_HALF,
  computeRampHeightAt,
  getMapById,
  MapId,
  PVP_MAP_BOXES,
  PVP_MAP_HALF_INNER,
  PVP_MAP_RAMPS,
} from './maps';
import { createBaseplateTopTexture, createBaseplateTrimTexture } from './pixelTextures';
import { SkyAtmosphere, SUN_LIGHT_DIR } from './skyAtmosphere';

const DYNAMIC_MAP_IDS: ReadonlyArray<Extract<MapId, 'city' | 'pvp'>> = ['city', 'pvp'];

const snapshotCache = new Map<MapId, ReadonlyArray<string>>();
const listeners = new Set<() => void>();
let renderScheduled = false;
let renderCompleted = false;

function notifyListeners(): void {
  listeners.forEach((listener) => listener());
}

function detectSoftwareWebGL(): boolean {
  try {
    const probeCanvas = document.createElement('canvas');
    const gl =
      (probeCanvas.getContext('webgl2') as WebGL2RenderingContext | null) ||
      (probeCanvas.getContext('webgl') as WebGLRenderingContext | null);
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const rendererStr = String(gl.getParameter(param) ?? '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(rendererStr);
  } catch {
    return true;
  }
}

interface CameraShotSpec {
  pos: [number, number, number];
  target: [number, number, number];
  fov?: number;
}

const CITY_SHOTS: ReadonlyArray<CameraShotSpec> = [
  { pos: [38, 25, 56], target: [0, 3, -6], fov: 50 },
  { pos: [-25, 10.5, 31], target: [16, 4.5, -18], fov: 52 },
];

const PVP_SHOTS: ReadonlyArray<CameraShotSpec> = [
  { pos: [-40, 23, 58], target: [2, 2.2, -6], fov: 50 },
  { pos: [40, 20, -56], target: [-2, 2.2, 8], fov: 50 },
];

interface SceneResources {
  geometries: THREE.BufferGeometry[];
  materials: THREE.Material[];
  textures: THREE.Texture[];
  oceanMat?: THREE.ShaderMaterial;
}

function buildCityPreviewGeometry(
  scene: THREE.Scene,
  maxAniso: number,
  res: SceneResources,
): void {
  const innerSpan = CITY_MAP_HALF_INNER * 2;
  const outerSpan = CITY_MAP_HALF_OUTER * 2;
  const borderThick = CITY_MAP_HALF_OUTER - CITY_MAP_HALF_INNER;
  const skirtHeight = 2.4;

  const groundSet = createCityGroundTextures(
    maxAniso,
    CITY_MAP_HALF_INNER,
    CITY_MAP_PLAZA_HALF,
  );
  const aoDecalTex = createGroundAoDecalTexture();
  res.textures.push(groundSet.map, groundSet.roughnessMap);

  const groundTopMat = new THREE.MeshStandardMaterial({
    map: groundSet.map,
    roughnessMap: groundSet.roughnessMap,
    roughness: 1.0,
    metalness: 0.03,
    envMapIntensity: 0.62,
  });
  const seawallMat = new THREE.MeshStandardMaterial({
    color: '#7B8AA2',
    roughness: 0.78,
    metalness: 0.08,
    envMapIntensity: 0.65,
  });
  const skirtMat = new THREE.MeshStandardMaterial({
    color: '#46546A',
    roughness: 0.9,
    metalness: 0.04,
  });
  const roofCapMat = new THREE.MeshStandardMaterial({
    color: '#3A4A64',
    roughness: 0.58,
    metalness: 0.16,
    envMapIntensity: 0.78,
  });
  const aoDecalMat = new THREE.MeshBasicMaterial({
    map: aoDecalTex,
    transparent: true,
    depthWrite: false,
    opacity: 0.38,
    polygonOffset: true,
    polygonOffsetFactor: -1,
  });
  res.materials.push(groundTopMat, seawallMat, skirtMat, roofCapMat, aoDecalMat);

  const floorGeo = new THREE.BoxGeometry(innerSpan, skirtHeight, innerSpan);
  res.geometries.push(floorGeo);
  const floorMesh = new THREE.Mesh(floorGeo, [
    skirtMat,
    skirtMat,
    groundTopMat,
    skirtMat,
    skirtMat,
    skirtMat,
  ]);
  floorMesh.position.set(0, -skirtHeight / 2, 0);
  floorMesh.receiveShadow = true;
  scene.add(floorMesh);

  const seawallTopLift = 0.06;
  const totalWallHeight = skirtHeight + seawallTopLift;
  const wallCenterY = (seawallTopLift - skirtHeight) / 2;
  const nsGeo = new THREE.BoxGeometry(outerSpan, totalWallHeight, borderThick);
  const ewGeo = new THREE.BoxGeometry(borderThick, totalWallHeight, innerSpan);
  res.geometries.push(nsGeo, ewGeo);
  const offset = CITY_MAP_HALF_INNER + borderThick / 2;

  for (const [geo, x, z] of [
    [nsGeo, 0, -offset],
    [nsGeo, 0, offset],
    [ewGeo, -offset, 0],
    [ewGeo, offset, 0],
  ] as const) {
    const wall = new THREE.Mesh(geo, seawallMat);
    wall.position.set(x, wallCenterY, z);
    wall.receiveShadow = true;
    scene.add(wall);
  }

  const oceanGeo = new THREE.PlaneGeometry(760, 760);
  oceanGeo.rotateX(-Math.PI / 2);
  const oceanMat = createStylizedOceanMaterial(CITY_MAP_HALF_OUTER);
  oceanMat.uniforms.uFogNear.value = 60;
  oceanMat.uniforms.uFogFar.value = 230;
  res.oceanMat = oceanMat;
  res.geometries.push(oceanGeo);
  res.materials.push(oceanMat);
  const oceanMesh = new THREE.Mesh(oceanGeo, oceanMat);
  oceanMesh.position.set(0, -0.35, 0);
  scene.add(oceanMesh);

  const palettes: ReadonlyArray<[string, string]> = [
    ['#F2D6A8', '#C6A678'],
    ['#82BCE8', '#568BB8'],
    ['#E88F7A', '#B86655'],
    ['#8ED1AB', '#5D9B78'],
  ];
  const facadeSets = palettes.map(([wallHex, trimHex]) =>
    createCityBuildingFacadeTextures(maxAniso, wallHex, trimHex),
  );
  for (const fs of facadeSets) {
    res.textures.push(fs.map, fs.roughnessMap);
  }

  for (const b of CITY_MAP_BUILDINGS) {
    const fSet = facadeSets[b.paletteIndex];
    const uTiles = Math.max(1, Math.round(Math.max(b.w, b.d) / 5.5));
    const vTiles = Math.max(1, Math.round(b.h / 4.5));

    const sideMap = fSet.map.clone();
    sideMap.repeat.set(uTiles, vTiles);
    sideMap.needsUpdate = true;

    const sideRough = fSet.roughnessMap.clone();
    sideRough.repeat.set(uTiles, vTiles);
    sideRough.needsUpdate = true;
    res.textures.push(sideMap, sideRough);

    const wallMat = new THREE.MeshStandardMaterial({
      map: sideMap,
      roughnessMap: sideRough,
      roughness: 0.92,
      metalness: 0.1,
      envMapIntensity: 0.72,
    });
    res.materials.push(wallMat);

    const bGeo = new THREE.BoxGeometry(b.w, b.h, b.d);
    const capGeo = new THREE.BoxGeometry(b.w + 0.36, 0.35, b.d + 0.36);
    const aoGeo = new THREE.PlaneGeometry(b.w + 1.8, b.d + 1.8);
    aoGeo.rotateX(-Math.PI / 2);
    res.geometries.push(bGeo, capGeo, aoGeo);

    const bMesh = new THREE.Mesh(bGeo, [
      wallMat,
      wallMat,
      roofCapMat,
      skirtMat,
      wallMat,
      wallMat,
    ]);
    bMesh.position.set(b.x, b.h * 0.5, b.z);
    bMesh.castShadow = true;
    bMesh.receiveShadow = true;
    scene.add(bMesh);

    const capMesh = new THREE.Mesh(capGeo, roofCapMat);
    capMesh.position.set(b.x, b.h + 0.175, b.z);
    capMesh.castShadow = true;
    capMesh.receiveShadow = true;
    scene.add(capMesh);

    const aoDecal = new THREE.Mesh(aoGeo, aoDecalMat);
    aoDecal.position.set(b.x, 0.01, b.z);
    scene.add(aoDecal);
  }
}

function buildPvpPreviewGeometry(
  scene: THREE.Scene,
  maxAniso: number,
  res: SceneResources,
): void {
  const innerSpan = PVP_MAP_HALF_INNER * 2;
  const skirtHeight = 2.4;

  const floorSet = createBaseplateSurfaceTextures(maxAniso, PVP_MAP_HALF_INNER);
  const wallTex = createBaseplateTrimTexture(maxAniso);
  const deckUnitTex = createBaseplateTopTexture(maxAniso, 3);
  const platformSideSet = createArchitecturalPanelTextures(
    maxAniso,
    '#1C2B4D',
    '#35528B',
    2,
    1,
  );
  const aoDecalTex = createGroundAoDecalTexture();
  res.textures.push(
    floorSet.map,
    floorSet.roughnessMap,
    floorSet.normalMap,
    wallTex,
    deckUnitTex,
    platformSideSet.map,
    platformSideSet.roughnessMap,
    platformSideSet.aoMap,
    platformSideSet.normalMap,
  );

  const floorTopMat = new THREE.MeshStandardMaterial({
    map: floorSet.map,
    roughnessMap: floorSet.roughnessMap,
    normalMap: floorSet.normalMap,
    normalScale: new THREE.Vector2(0.32, 0.32),
    roughness: 1.0,
    metalness: 0.04,
    envMapIntensity: 0.65,
  });
  const skirtMat = new THREE.MeshStandardMaterial({
    color: '#111A30',
    roughness: 0.9,
    metalness: 0.02,
  });
  const platformSideMat = new THREE.MeshStandardMaterial({
    map: platformSideSet.map,
    roughnessMap: platformSideSet.roughnessMap,
    aoMap: platformSideSet.aoMap,
    aoMapIntensity: 0.7,
    normalMap: platformSideSet.normalMap,
    normalScale: new THREE.Vector2(0.42, 0.42),
    roughness: 0.92,
    metalness: 0.12,
    envMapIntensity: 0.72,
  });
  const rampTopMat = new THREE.MeshStandardMaterial({
    map: deckUnitTex,
    color: '#C8DCFF',
    roughness: 0.68,
    metalness: 0.08,
    envMapIntensity: 0.68,
  });
  const trimAccentMat = new THREE.MeshStandardMaterial({
    color: '#3B5893',
    roughness: 0.52,
    metalness: 0.22,
    envMapIntensity: 0.85,
  });
  const aoDecalMat = new THREE.MeshBasicMaterial({
    map: aoDecalTex,
    transparent: true,
    depthWrite: false,
    opacity: 0.42,
    polygonOffset: true,
    polygonOffsetFactor: -1,
  });
  res.materials.push(
    floorTopMat,
    skirtMat,
    platformSideMat,
    rampTopMat,
    trimAccentMat,
    aoDecalMat,
  );

  const floorGeo = new THREE.BoxGeometry(innerSpan, skirtHeight, innerSpan);
  res.geometries.push(floorGeo);
  const floorMesh = new THREE.Mesh(floorGeo, [
    skirtMat,
    skirtMat,
    floorTopMat,
    skirtMat,
    skirtMat,
    skirtMat,
  ]);
  floorMesh.position.set(0, -skirtHeight / 2, 0);
  floorMesh.receiveShadow = true;
  scene.add(floorMesh);

  for (const b of PVP_MAP_BOXES) {
    const geo = new THREE.BoxGeometry(b.w, b.h, b.d);
    geo.setAttribute('uv2', geo.attributes.uv);
    res.geometries.push(geo);

    let mesh: THREE.Mesh;
    if (b.kind === 'wall') {
      const wallSideTiled = wallTex.clone();
      wallSideTiled.repeat.set(
        Math.max(1, Math.round(Math.max(b.w, b.d) / 4)),
        1.4,
      );
      wallSideTiled.needsUpdate = true;
      res.textures.push(wallSideTiled);
      const wMat = new THREE.MeshStandardMaterial({
        map: wallSideTiled,
        roughness: 0.74,
        metalness: 0.1,
        envMapIntensity: 0.72,
      });
      res.materials.push(wMat);
      mesh = new THREE.Mesh(geo, [
        wMat,
        wMat,
        trimAccentMat,
        skirtMat,
        wMat,
        wMat,
      ]);
    } else if (b.kind === 'platform') {
      const deckTiled = deckUnitTex.clone();
      deckTiled.repeat.set(Math.max(1, b.w / 6), Math.max(1, b.d / 6));
      deckTiled.needsUpdate = true;
      res.textures.push(deckTiled);
      const topMat = new THREE.MeshStandardMaterial({
        map: deckTiled,
        color: b.color ?? '#FFFFFF',
        roughness: 0.64,
        metalness: 0.08,
        envMapIntensity: 0.72,
      });
      res.materials.push(topMat);
      mesh = new THREE.Mesh(geo, [
        platformSideMat,
        platformSideMat,
        topMat,
        skirtMat,
        platformSideMat,
        platformSideMat,
      ]);
    } else {
      const blockSet = createArchitecturalPanelTextures(
        maxAniso,
        b.color ?? '#2B4272',
        '#476AB0',
        1,
        1,
      );
      res.textures.push(
        blockSet.map,
        blockSet.roughnessMap,
        blockSet.aoMap,
        blockSet.normalMap,
      );
      const blockMat = new THREE.MeshStandardMaterial({
        map: blockSet.map,
        roughnessMap: blockSet.roughnessMap,
        aoMap: blockSet.aoMap,
        aoMapIntensity: 0.68,
        normalMap: blockSet.normalMap,
        normalScale: new THREE.Vector2(0.4, 0.4),
        roughness: 0.88,
        metalness: 0.16,
        envMapIntensity: 0.76,
      });
      res.materials.push(blockMat);
      mesh = new THREE.Mesh(geo, [
        blockMat,
        blockMat,
        trimAccentMat,
        skirtMat,
        blockMat,
        blockMat,
      ]);
    }

    mesh.position.set(b.x, b.y + b.h * 0.5, b.z);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    scene.add(mesh);

    if (b.kind !== 'wall') {
      const aoGeo = new THREE.PlaneGeometry(b.w + 1.15, b.d + 1.15);
      aoGeo.rotateX(-Math.PI / 2);
      res.geometries.push(aoGeo);
      const aoDecal = new THREE.Mesh(aoGeo, aoDecalMat);
      aoDecal.position.set(b.x, b.y + 0.008, b.z);
      scene.add(aoDecal);
    }
  }

  for (const r of PVP_MAP_RAMPS) {
    const hBL = computeRampHeightAt(r.minX, r.minZ, r);
    const hBR = computeRampHeightAt(r.maxX, r.minZ, r);
    const hFR = computeRampHeightAt(r.maxX, r.maxZ, r);
    const hFL = computeRampHeightAt(r.minX, r.maxZ, r);

    const pBL: [number, number, number] = [r.minX, r.baseY, r.minZ];
    const pBR: [number, number, number] = [r.maxX, r.baseY, r.minZ];
    const pFR: [number, number, number] = [r.maxX, r.baseY, r.maxZ];
    const pFL: [number, number, number] = [r.minX, r.baseY, r.maxZ];

    const tBL: [number, number, number] = [r.minX, hBL, r.minZ];
    const tBR: [number, number, number] = [r.maxX, hBR, r.minZ];
    const tFR: [number, number, number] = [r.maxX, hFR, r.maxZ];
    const tFL: [number, number, number] = [r.minX, hFL, r.maxZ];

    const verts: number[] = [];
    const uvs: number[] = [];
    const pushTri = (
      a: [number, number, number],
      b: [number, number, number],
      c: [number, number, number],
      isTop: boolean,
    ) => {
      verts.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
      if (isTop) {
        uvs.push(a[0] / 6, a[2] / 6, b[0] / 6, b[2] / 6, c[0] / 6, c[2] / 6);
      } else {
        uvs.push(
          (a[0] + a[2]) / 4,
          a[1] / 4,
          (b[0] + b[2]) / 4,
          b[1] / 4,
          (c[0] + c[2]) / 4,
          c[1] / 4,
        );
      }
    };

    pushTri(tBL, tFL, tFR, true);
    pushTri(tBL, tFR, tBR, true);
    pushTri(pBL, pFL, tFL, false);
    pushTri(pBL, tFL, tBL, false);
    pushTri(pBR, tBR, tFR, false);
    pushTri(pBR, tFR, pFR, false);
    pushTri(pBL, tBL, tBR, false);
    pushTri(pBL, tBR, pBR, false);
    pushTri(pFL, pFR, tFR, false);
    pushTri(pFL, tFR, tFL, false);

    const rampGeo = new THREE.BufferGeometry();
    rampGeo.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
    rampGeo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    rampGeo.computeVertexNormals();
    res.geometries.push(rampGeo);

    const rampMesh = new THREE.Mesh(rampGeo, rampTopMat);
    rampMesh.castShadow = true;
    rampMesh.receiveShadow = true;
    scene.add(rampMesh);

    const rampAoGeo = new THREE.PlaneGeometry(
      r.maxX - r.minX + 0.9,
      r.maxZ - r.minZ + 0.9,
    );
    rampAoGeo.rotateX(-Math.PI / 2);
    res.geometries.push(rampAoGeo);
    const rampAo = new THREE.Mesh(rampAoGeo, aoDecalMat);
    rampAo.position.set(
      (r.minX + r.maxX) * 0.5,
      r.baseY + 0.008,
      (r.minZ + r.maxZ) * 0.5,
    );
    scene.add(rampAo);
  }
}

function render2DFallbackShots(mapId: 'city' | 'pvp'): ReadonlyArray<string> {
  const width = 960;
  const height = 540;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return [];

  ctx.fillStyle = mapId === 'city' ? '#1FA8E0' : '#182848';
  ctx.fillRect(0, 0, width, height);

  if (mapId === 'city') {
    const pad = 42;
    const span = Math.min(width, height) - pad * 2;
    const ox = (width - span) * 0.5;
    const oy = (height - span) * 0.5;
    const scale = span / (CITY_MAP_HALF_INNER * 2);
    const toX = (wx: number) => ox + (wx + CITY_MAP_HALF_INNER) * scale;
    const toY = (wz: number) => oy + (wz + CITY_MAP_HALF_INNER) * scale;

    ctx.fillStyle = '#C9D2DF';
    ctx.fillRect(ox, oy, span, span);
    ctx.fillStyle = '#2E3545';
    ctx.fillRect(toX(-40), toY(-40), 80 * scale, 80 * scale);
    ctx.fillStyle = '#DFE5F0';
    ctx.fillRect(
      toX(-CITY_MAP_PLAZA_HALF),
      toY(-CITY_MAP_PLAZA_HALF),
      CITY_MAP_PLAZA_HALF * 2 * scale,
      CITY_MAP_PLAZA_HALF * 2 * scale,
    );

    const colors = ['#F2D6A8', '#82BCE8', '#E88F7A', '#8ED1AB'];
    for (const b of CITY_MAP_BUILDINGS) {
      ctx.fillStyle = colors[b.paletteIndex];
      ctx.fillRect(
        toX(b.x - b.w * 0.5),
        toY(b.z - b.d * 0.5),
        b.w * scale,
        b.d * scale,
      );
    }
  } else {
    const span = Math.min(width, height) - 48;
    const ox = (width - span) * 0.5;
    const oy = (height - span) * 0.5;
    const scale = span / (PVP_MAP_HALF_INNER * 2);
    const toX = (wx: number) => ox + (wx + PVP_MAP_HALF_INNER) * scale;
    const toY = (wz: number) => oy + (wz + PVP_MAP_HALF_INNER) * scale;

    ctx.fillStyle = '#182848';
    ctx.fillRect(ox, oy, span, span);
    for (const b of PVP_MAP_BOXES) {
      ctx.fillStyle = b.color ?? '#29406E';
      ctx.fillRect(
        toX(b.x - b.w * 0.5),
        toY(b.z - b.d * 0.5),
        b.w * scale,
        b.d * scale,
      );
    }
  }

  const url = canvas.toDataURL('image/jpeg', 0.88);
  return [url, url];
}

function disposeSceneResources(res: SceneResources): void {
  res.geometries.forEach((g) => g.dispose());
  res.materials.forEach((m) => m.dispose());
  res.textures.forEach((t) => t.dispose());
}

function renderAllDynamicSnapshots(): void {
  if (renderCompleted) return;
  renderCompleted = true;

  const isSoftwareGl = detectSoftwareWebGL();
  const width = isSoftwareGl ? 960 : 1280;
  const height = isSoftwareGl ? 540 : 720;

  let renderer: THREE.WebGLRenderer | null = null;
  let envRT: THREE.WebGLRenderTarget | null = null;

  try {
    renderer = new THREE.WebGLRenderer({
      antialias: !isSoftwareGl,
      preserveDrawingBuffer: true,
      powerPreference: 'high-performance',
    });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 0.98;
    renderer.setPixelRatio(1);
    renderer.setSize(width, height, false);
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    envRT = createCartoonSkyEnvironment(renderer);
    const maxAniso = Math.min(renderer.capabilities.getMaxAnisotropy(), isSoftwareGl ? 2 : 8);
    const horizonColor = 0xc2e0fa;
    const origin = new THREE.Vector3(0, 0, 0);

    for (const mapId of DYNAMIC_MAP_IDS) {
      const scene = new THREE.Scene();
      scene.background = new THREE.Color(horizonColor);
      scene.fog = new THREE.Fog(horizonColor, mapId === 'city' ? 60 : 62, 230);
      scene.environment = envRT.texture;
      scene.environmentIntensity = 0.72;

      const skyGeo = new THREE.SphereGeometry(260, 32, 20);
      const skyMat = createStylizedSkyDomeMaterial(SUN_LIGHT_DIR);
      const skyDome = new THREE.Mesh(skyGeo, skyMat);
      scene.add(skyDome);

      const skyAtmosphere = new SkyAtmosphere(isSoftwareGl ? 'medium' : 'high');
      scene.add(skyAtmosphere.group);

      const hemiLight = new THREE.HemisphereLight(0xaadfff, 0x223868, 1.14);
      hemiLight.position.set(0, 32, 0);
      scene.add(hemiLight);

      const sunLight = new THREE.DirectionalLight(0xfff2da, 1.36);
      sunLight.position.copy(SUN_LIGHT_DIR).multiplyScalar(82);
      sunLight.target.position.set(0, 0, 0);
      if (!isSoftwareGl) {
        sunLight.castShadow = true;
        sunLight.shadow.mapSize.set(2048, 2048);
        sunLight.shadow.camera.near = 2;
        sunLight.shadow.camera.far = 210;
        const d = 82;
        sunLight.shadow.camera.left = -d;
        sunLight.shadow.camera.right = d;
        sunLight.shadow.camera.top = d;
        sunLight.shadow.camera.bottom = -d;
        sunLight.shadow.bias = -0.0003;
        sunLight.shadow.normalBias = 0.024;
      }
      scene.add(sunLight);
      scene.add(sunLight.target);

      const rimLight = new THREE.DirectionalLight(0x84c4ff, 0.5);
      rimLight.position.set(-14, 12, 18);
      scene.add(rimLight);

      const groundBounceLight = new THREE.DirectionalLight(0xffdfb8, 0.24);
      groundBounceLight.position.set(-8, -4, -10);
      scene.add(groundBounceLight);

      const resources: SceneResources = {
        geometries: [skyGeo],
        materials: [skyMat],
        textures: [],
      };

      if (mapId === 'city') {
        buildCityPreviewGeometry(scene, maxAniso, resources);
      } else {
        buildPvpPreviewGeometry(scene, maxAniso, resources);
      }

      const shotsSpec = mapId === 'city' ? CITY_SHOTS : PVP_SHOTS;
      const urls: string[] = [];

      for (const shot of shotsSpec) {
        const camera = new THREE.PerspectiveCamera(
          shot.fov ?? 50,
          width / height,
          0.2,
          440,
        );
        camera.position.set(shot.pos[0], shot.pos[1], shot.pos[2]);
        camera.lookAt(shot.target[0], shot.target[1], shot.target[2]);
        camera.updateMatrixWorld();

        skyDome.position.copy(camera.position);
        skyAtmosphere.update(0.016, origin, camera);

        renderer.render(scene, camera);
        urls.push(renderer.domElement.toDataURL('image/jpeg', 0.92));
      }

      snapshotCache.set(mapId, urls);
      skyAtmosphere.dispose();
      disposeSceneResources(resources);
    }
  } catch {
    for (const mapId of DYNAMIC_MAP_IDS) {
      if (!snapshotCache.has(mapId)) {
        snapshotCache.set(mapId, render2DFallbackShots(mapId));
      }
    }
  } finally {
    envRT?.dispose();
    if (renderer) {
      const gl = renderer.getContext();
      renderer.dispose();
      gl?.getExtension('WEBGL_lose_context')?.loseContext();
    }
  }

  notifyListeners();
}

export function preloadDynamicMapScreenshots(): void {
  if (renderCompleted || renderScheduled) return;
  renderScheduled = true;
  if (typeof window === 'undefined') return;
  window.requestAnimationFrame(() => {
    renderAllDynamicSnapshots();
  });
}

export function getResolvedMapScreenshots(mapId: MapId): ReadonlyArray<string> {
  const cached = snapshotCache.get(mapId);
  if (cached && cached.length > 0) return cached;
  return getMapById(mapId).screenshots;
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function useMapScreenshots(mapId: MapId): ReadonlyArray<string> {
  const isDynamic = mapId === 'city' || mapId === 'pvp';

  useEffect(() => {
    if (isDynamic) {
      preloadDynamicMapScreenshots();
    }
  }, [isDynamic]);

  return useSyncExternalStore(
    subscribe,
    () => getResolvedMapScreenshots(mapId),
    () => getMapById(mapId).screenshots,
  );
}
