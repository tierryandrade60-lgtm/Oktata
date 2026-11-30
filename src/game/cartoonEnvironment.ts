import * as THREE from 'three';

export interface BaseplateTextureSet {
  map: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
  normalMap: THREE.CanvasTexture;
  dispose: () => void;
}

export interface ArchitecturalTextureSet {
  map: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
  aoMap: THREE.CanvasTexture;
  normalMap: THREE.CanvasTexture;
  dispose: () => void;
}

/**
 * Generates a vibrant, stylized outdoor sky + warm sun + navy arena ground-bounce
 * environment map via PMREMGenerator so metallic armor, shields, and satin surfaces
 * reflect bright cerulean sky and warm sun highlights rather than flat indoor grey.
 */
export function createCartoonSkyEnvironment(
  renderer: THREE.WebGLRenderer,
): THREE.WebGLRenderTarget {
  const envScene = new THREE.Scene();

  // Gradient sky sphere inside PMREM capture
  const skyGeo = new THREE.SphereGeometry(20, 24, 16);
  const skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {
      uSunDir: { value: new THREE.Vector3(46, 28, -110).normalize() },
    },
    vertexShader: /* glsl */ `
      varying vec3 vWorldDir;
      void main() {
        vWorldDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uSunDir;
      varying vec3 vWorldDir;
      void main() {
        vec3 d = normalize(vWorldDir);
        float y = d.y;

        vec3 zenith = vec3(0.24, 0.52, 0.90);
        vec3 midSky = vec3(0.46, 0.74, 0.98);
        vec3 horizon = vec3(0.78, 0.90, 1.00);
        vec3 groundRim = vec3(0.16, 0.27, 0.48);
        vec3 groundDeep = vec3(0.08, 0.14, 0.27);

        vec3 col;
        if (y >= 0.0) {
          float t1 = smoothstep(0.0, 0.35, y);
          float t2 = smoothstep(0.30, 0.92, y);
          col = mix(horizon, midSky, t1);
          col = mix(col, zenith, t2);
        } else {
          float g = smoothstep(0.0, -0.55, y);
          col = mix(groundRim, groundDeep, g);
        }

        // Softened sun specular source for crisp metallic glints without white clipping
        float sunDot = max(dot(d, uSunDir), 0.0);
        col += vec3(1.0, 0.92, 0.74) * pow(sunDot, 10.0) * 0.52;
        col += vec3(1.0, 0.98, 0.90) * pow(sunDot, 96.0) * 2.2;

        // Subtle cool sky fill panel opposite the sun for hero rim reflections
        vec3 fillDir = normalize(vec3(-0.6, 0.35, 0.72));
        float fillDot = max(dot(d, fillDir), 0.0);
        col += vec3(0.55, 0.80, 1.0) * pow(fillDot, 5.0) * 0.42;

        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  const skyMesh = new THREE.Mesh(skyGeo, skyMat);
  envScene.add(skyMesh);

  // Soft studio-outdoor bright key bounce boxes so flat reflective armor catches crisp shapes
  const cloudCardMat = new THREE.MeshBasicMaterial({ color: 0xf4f9ff });
  const cardGeo = new THREE.PlaneGeometry(8, 3.2);
  const card1 = new THREE.Mesh(cardGeo, cloudCardMat);
  card1.position.set(8, 7, -10);
  card1.lookAt(0, 0, 0);
  const card2 = new THREE.Mesh(cardGeo, cloudCardMat);
  card2.position.set(-10, 6, 6);
  card2.lookAt(0, 0, 0);
  envScene.add(card1, card2);

  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileEquirectangularShader();
  const rt = pmrem.fromScene(envScene, 0.03);

  skyGeo.dispose();
  skyMat.dispose();
  cardGeo.dispose();
  cloudCardMat.dispose();
  pmrem.dispose();

  return rt;
}

/**
 * Custom stylized atmospheric sky dome shader featuring multi-band cerulean gradients,
 * warm Mie sun halo, subtle drifting high-altitude cirrus wisps, and seamless horizon mist.
 */
export function createStylizedSkyDomeMaterial(
  sunDir: THREE.Vector3,
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: {
      uSunDir: { value: sunDir.clone().normalize() },
      uTime: { value: 0 },
      uHorizonColor: { value: new THREE.Color(0xc2e0fa) },
      uRitualRed: { value: 0 },
    },
    vertexShader: /* glsl */ `
      varying vec3 vDir;
      void main() {
        vDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uSunDir;
      uniform float uTime;
      uniform vec3 uHorizonColor;
      uniform float uRitualRed;
      varying vec3 vDir;

      float hash21(vec2 p) {
        p = fract(p * vec2(123.34, 456.21));
        p += dot(p, p + 45.32);
        return fract(p.x * p.y);
      }

      float noise2(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        vec2 u = f * f * (3.0 - 2.0 * f);
        float a = hash21(i);
        float b = hash21(i + vec2(1.0, 0.0));
        float c = hash21(i + vec2(0.0, 1.0));
        float d = hash21(i + vec2(1.0, 1.0));
        return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
      }

      float fbm(vec2 p) {
        float v = 0.0;
        float a = 0.5;
        mat2 rot = mat2(0.8, 0.6, -0.6, 0.8);
        for (int i = 0; i < 4; i++) {
          v += a * noise2(p);
          p = rot * p * 2.03 + vec2(13.1, 7.7);
          a *= 0.5;
        }
        return v;
      }

      void main() {
        vec3 d = normalize(vDir);
        float y = d.y;
        float rMix = clamp(uRitualRed, 0.0, 1.0);

        // Vibrant stylized cartoon sky gradient (shifts to dark crimson during Supreme Ritual)
        vec3 zenithCol = mix(vec3(0.20, 0.45, 0.82), vec3(0.09, 0.01, 0.025), rMix);
        vec3 upperMidCol = mix(vec3(0.36, 0.65, 0.93), vec3(0.26, 0.02, 0.055), rMix);
        vec3 lowerSkyCol = mix(vec3(0.60, 0.81, 0.98), vec3(0.42, 0.035, 0.075), rMix);
        vec3 horizonCol = uHorizonColor;
        vec3 nadirCol = mix(vec3(0.18, 0.28, 0.46), vec3(0.07, 0.008, 0.02), rMix);

        float upperT = smoothstep(0.12, 0.72, max(y, 0.0));
        float midT = smoothstep(0.0, 0.22, max(y, 0.0));
        // Subtle stylized sky banding for cohesive pixel-art atmosphere
        float qMid = floor(midT * 8.0 + 0.5) / 8.0;
        float qUpper = floor(upperT * 8.0 + 0.5) / 8.0;
        vec3 sky = mix(horizonCol, lowerSkyCol, smoothstep(0.0, 0.09, max(y, 0.0)));
        sky = mix(sky, upperMidCol, mix(midT, qMid, 0.45));
        sky = mix(sky, zenithCol, mix(upperT, qUpper, 0.45));

        // Below horizon smooth atmospheric plunge
        float belowT = smoothstep(0.0, -0.45, y);
        sky = mix(sky, nadirCol, belowT);

        // Warm Mie forward-scattering around sun direction
        float sunCos = max(dot(d, uSunDir), 0.0);
        float wideMie = pow(sunCos, 3.0) * 0.24;
        float tightMie = pow(sunCos, 18.0) * 0.34;
        vec3 warmSunTint = mix(vec3(1.0, 0.90, 0.72), vec3(1.0, 0.22, 0.20), rMix);
        sky = mix(sky, sky + warmSunTint * (wideMie + tightMie), smoothstep(-0.08, 0.25, y));

        // Crisp quantized pixel-art cirrus bands on upper dome
        if (y > 0.04) {
          vec2 skyUv = floor((d.xz / (y + 0.24)) * 28.0) / 28.0;
          vec2 wind1 = vec2(uTime * 0.012, uTime * 0.003);
          vec2 wind2 = vec2(uTime * 0.007, -uTime * 0.002);
          float wispA = fbm(skyUv * 1.15 + wind1);
          float wispB = fbm(skyUv * 2.3 - wind2 + vec2(4.2, 1.9));
          float cirrusRaw = smoothstep(0.52, 0.80, wispA * 0.68 + wispB * 0.32);
          float cirrus = floor(cirrusRaw * 3.0 + 0.25) / 3.0;
          float altMask = smoothstep(0.05, 0.24, y) * (1.0 - smoothstep(0.72, 0.98, y));
          vec3 cirrusBase = mix(vec3(0.92, 0.96, 1.0), vec3(0.55, 0.09, 0.13), rMix);
          vec3 cirrusSun = mix(vec3(1.0, 0.96, 0.86), vec3(0.92, 0.24, 0.28), rMix);
          vec3 cirrusCol = mix(cirrusBase, cirrusSun, pow(sunCos, 4.0));
          sky = mix(sky, cirrusCol, cirrus * altMask * 0.3);
        }

        // Clean horizon mist band blending seamlessly into Three.Fog
        float horizonBand = exp(-abs(y) * 14.0);
        vec3 horizonGlow = mix(vec3(0.95, 0.93, 0.88), vec3(0.68, 0.08, 0.14), rMix);
        vec3 sunHorizon = mix(horizonCol, horizonGlow, pow(sunCos, 4.0) * 0.35);
        sky = mix(sky, sunHorizon, horizonBand * 0.55);

        gl_FragColor = vec4(sky, 1.0);
        #include <colorspace_fragment>
      }
    `,
  });
}

/**
 * Upgraded stylized cartoon PBR texture set for the iconic dark-blue square baseplate.
 * Preserves the crisp white grid lines and #182848 dark-blue palette while adding
 * subtle tile bevel normals, satin tile-center roughness contrast, and intersection ticks.
 */
export function createBaseplateSurfaceTextures(
  maxAnisotropy: number,
  repeatCount = 108,
): BaseplateTextureSet {
  const size = 32;

  // 1. Pixel-Art Albedo Map (sRGB)
  const albedoCanvas = document.createElement('canvas');
  albedoCanvas.width = size;
  albedoCanvas.height = size;
  const aCtx = albedoCanvas.getContext('2d')!;
  aCtx.imageSmoothingEnabled = false;

  // Stepped pixel baseplate tile with subtle top-left highlight & bottom-right recess
  aCtx.fillStyle = '#182848';
  aCtx.fillRect(0, 0, size, size);
  aCtx.fillStyle = '#1D3158';
  aCtx.fillRect(2, 2, size - 4, size - 4);
  aCtx.fillStyle = '#213763';
  aCtx.fillRect(4, 4, size - 8, 2);
  aCtx.fillRect(4, 4, 2, size - 8);
  // Subtle pixel tile micro-dither accents
  aCtx.fillStyle = '#192B4D';
  aCtx.fillRect(10, 10, 4, 4);
  aCtx.fillRect(18, 18, 4, 4);
  aCtx.fillRect(10, 20, 2, 2);
  aCtx.fillRect(20, 10, 2, 2);

  // Crisp 1-pixel square grid border + bright corner intersection crosses
  aCtx.fillStyle = 'rgba(232, 242, 255, 0.44)';
  aCtx.fillRect(0, 0, size, 1);
  aCtx.fillRect(0, 0, 1, size);
  aCtx.fillStyle = 'rgba(255, 255, 255, 0.68)';
  aCtx.fillRect(0, 0, 3, 1);
  aCtx.fillRect(0, 0, 1, 3);
  aCtx.fillRect(size - 2, 0, 2, 1);
  aCtx.fillRect(0, size - 2, 1, 2);

  // 2. Roughness Map (linear) — stepped satin pixel tile interior, matte grout
  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = size;
  roughCanvas.height = size;
  const rCtx = roughCanvas.getContext('2d')!;
  rCtx.imageSmoothingEnabled = false;
  rCtx.fillStyle = 'rgb(142, 142, 142)';
  rCtx.fillRect(0, 0, size, size);
  rCtx.fillStyle = 'rgb(126, 126, 126)';
  rCtx.fillRect(3, 3, size - 6, size - 6);
  rCtx.fillStyle = 'rgb(138, 138, 138)';
  rCtx.fillRect(10, 10, 12, 12);
  rCtx.fillStyle = 'rgb(225, 225, 225)';
  rCtx.fillRect(0, 0, size, 1);
  rCtx.fillRect(0, 0, 1, size);

  // 3. Normal Map (linear) — crisp pixel bevel slope along grid edges
  const normCanvas = document.createElement('canvas');
  normCanvas.width = size;
  normCanvas.height = size;
  const nCtx = normCanvas.getContext('2d')!;
  nCtx.imageSmoothingEnabled = false;
  nCtx.fillStyle = 'rgb(128, 128, 255)';
  nCtx.fillRect(0, 0, size, size);
  nCtx.fillStyle = 'rgb(128, 162, 248)';
  nCtx.fillRect(1, 1, size - 2, 2);
  nCtx.fillStyle = 'rgb(128, 94, 248)';
  nCtx.fillRect(1, size - 2, size - 2, 2);
  nCtx.fillStyle = 'rgb(94, 128, 248)';
  nCtx.fillRect(1, 1, 2, size - 2);
  nCtx.fillStyle = 'rgb(162, 128, 248)';
  nCtx.fillRect(size - 2, 1, 2, size - 2);

  const configure = (tex: THREE.CanvasTexture, isSrgb: boolean) => {
    if (isSrgb) {
      tex.colorSpace = THREE.SRGBColorSpace;
    }
    tex.magFilter = THREE.NearestFilter;
    tex.minFilter = THREE.LinearMipmapLinearFilter;
    tex.generateMipmaps = true;
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(repeatCount, repeatCount);
    if (maxAnisotropy > 0) {
      tex.anisotropy = maxAnisotropy;
    }
    tex.needsUpdate = true;
    return tex;
  };

  const map = configure(new THREE.CanvasTexture(albedoCanvas), true);
  const roughnessMap = configure(new THREE.CanvasTexture(roughCanvas), false);
  const normalMap = configure(new THREE.CanvasTexture(normCanvas), false);

  return {
    map,
    roughnessMap,
    normalMap,
    dispose: () => {
      map.dispose();
      roughnessMap.dispose();
      normalMap.dispose();
    },
  };
}

/**
 * Generates clean stylized cartoon architectural panel textures (albedo, roughness, AO, normal)
 * for pillars, perimeter walls, elevated platforms, and cover blocks.
 */
export function createArchitecturalPanelTextures(
  maxAnisotropy: number,
  baseHex: string,
  trimHex: string,
  repeatX = 1,
  repeatY = 1,
): ArchitecturalTextureSet {
  const size = 32;

  // 1. Pixel-Art Architectural Panel Albedo
  const aCanvas = document.createElement('canvas');
  aCanvas.width = size;
  aCanvas.height = size;
  const aCtx = aCanvas.getContext('2d')!;
  aCtx.imageSmoothingEnabled = false;

  const baseCol = new THREE.Color(baseHex);
  const trimCol = new THREE.Color(trimHex);
  const lightCol = baseCol.clone().lerp(new THREE.Color('#ffffff'), 0.16);
  const darkCol = baseCol.clone().multiplyScalar(0.72);

  aCtx.fillStyle = `#${baseCol.getHexString()}`;
  aCtx.fillRect(0, 0, size, size);
  // Stepped pixel sun/shadow bands
  aCtx.fillStyle = `#${lightCol.getHexString()}`;
  aCtx.fillRect(0, 0, size, 5);
  aCtx.fillStyle = `#${darkCol.getHexString()}`;
  aCtx.fillRect(0, size - 5, size, 5);

  // Pixel panel border + crisp trim
  aCtx.fillStyle = `#${trimCol.getHexString()}`;
  aCtx.fillRect(2, 2, size - 4, 1);
  aCtx.fillRect(2, size - 3, size - 4, 1);
  aCtx.fillRect(2, 2, 1, size - 4);
  aCtx.fillRect(size - 3, 2, 1, size - 4);

  // Crisp pixel inner highlight & masonry cross-seam
  aCtx.fillStyle = 'rgba(255, 255, 255, 0.12)';
  aCtx.fillRect(3, 3, size - 6, 1);
  aCtx.fillStyle = 'rgba(5, 10, 24, 0.28)';
  aCtx.fillRect(0, 15, size, 2);
  aCtx.fillRect(15, 3, 2, size - 6);

  // Pixel corner rivets
  aCtx.fillStyle = 'rgba(220, 236, 255, 0.34)';
  for (const [rx, ry] of [
    [4, 4],
    [size - 5, 4],
    [4, size - 5],
    [size - 5, size - 5],
  ]) {
    aCtx.fillRect(rx, ry, 1, 1);
  }

  // 2. Roughness
  const rCanvas = document.createElement('canvas');
  rCanvas.width = size;
  rCanvas.height = size;
  const rCtx = rCanvas.getContext('2d')!;
  rCtx.imageSmoothingEnabled = false;
  rCtx.fillStyle = 'rgb(168, 168, 168)';
  rCtx.fillRect(0, 0, size, size);
  rCtx.fillStyle = 'rgb(112, 112, 112)';
  rCtx.fillRect(2, 2, size - 4, 1);
  rCtx.fillRect(2, size - 3, size - 4, 1);
  rCtx.fillStyle = 'rgb(218, 218, 218)';
  rCtx.fillRect(0, 15, size, 2);

  // 3. Ambient Occlusion (stepped vertical + seam crevice AO)
  const aoCanvas = document.createElement('canvas');
  aoCanvas.width = size;
  aoCanvas.height = size;
  const aoCtx = aoCanvas.getContext('2d')!;
  aoCtx.imageSmoothingEnabled = false;
  aoCtx.fillStyle = 'rgb(252, 252, 252)';
  aoCtx.fillRect(0, 0, size, size);
  aoCtx.fillStyle = 'rgb(220, 220, 220)';
  aoCtx.fillRect(0, 0, size, 4);
  aoCtx.fillStyle = 'rgb(155, 155, 155)';
  aoCtx.fillRect(0, size - 5, size, 5);
  aoCtx.fillStyle = 'rgb(198, 198, 198)';
  aoCtx.fillRect(0, 15, size, 2);

  // 4. Normal map (crisp pixel panel bevel)
  const nCanvas = document.createElement('canvas');
  nCanvas.width = size;
  nCanvas.height = size;
  const nCtx = nCanvas.getContext('2d')!;
  nCtx.imageSmoothingEnabled = false;
  nCtx.fillStyle = 'rgb(128, 128, 255)';
  nCtx.fillRect(0, 0, size, size);
  nCtx.fillStyle = 'rgb(128, 160, 248)';
  nCtx.fillRect(2, 2, size - 4, 1);
  nCtx.fillStyle = 'rgb(128, 96, 248)';
  nCtx.fillRect(2, size - 3, size - 4, 1);
  nCtx.fillStyle = 'rgb(96, 128, 248)';
  nCtx.fillRect(2, 2, 1, size - 4);
  nCtx.fillStyle = 'rgb(160, 128, 248)';
  nCtx.fillRect(size - 3, 2, 1, size - 4);

  const setup = (tex: THREE.CanvasTexture, isSrgb: boolean) => {
    if (isSrgb) {
      tex.colorSpace = THREE.SRGBColorSpace;
    }
    tex.magFilter = THREE.NearestFilter;
    tex.minFilter = THREE.LinearMipmapLinearFilter;
    tex.generateMipmaps = true;
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(repeatX, repeatY);
    if (maxAnisotropy > 0) {
      tex.anisotropy = maxAnisotropy;
    }
    tex.needsUpdate = true;
    return tex;
  };

  const map = setup(new THREE.CanvasTexture(aCanvas), true);
  const roughnessMap = setup(new THREE.CanvasTexture(rCanvas), false);
  const aoMap = setup(new THREE.CanvasTexture(aoCanvas), false);
  const normalMap = setup(new THREE.CanvasTexture(nCanvas), false);

  return {
    map,
    roughnessMap,
    aoMap,
    normalMap,
    dispose: () => {
      map.dispose();
      roughnessMap.dispose();
      aoMap.dispose();
      normalMap.dispose();
    },
  };
}

let cachedGroundAoTex: THREE.CanvasTexture | null = null;

/**
 * Soft rectangular/radial ground-contact ambient occlusion decal texture used to
 * ground pillars, walls, platforms, ramps, and blocks seamlessly to the floor.
 */
export function createGroundAoDecalTexture(): THREE.CanvasTexture {
  if (cachedGroundAoTex) return cachedGroundAoTex;
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  ctx.clearRect(0, 0, size, size);

  // Soft rectangular edge-falloff AO box
  const pad = 22;
  const inner = size - pad * 2;
  ctx.save();
  ctx.shadowColor = 'rgba(4, 8, 22, 0.72)';
  ctx.shadowBlur = 20;
  ctx.fillStyle = 'rgba(4, 8, 22, 0.72)';
  ctx.fillRect(pad, pad, inner, inner);
  ctx.restore();

  const tex = new THREE.CanvasTexture(canvas);
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  cachedGroundAoTex = tex;
  return tex;
}

export interface CityGroundTextureSet {
  map: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
  dispose: () => void;
}

/**
 * Generates a single crisp, zero-lag 1024x1024 ground texture + roughness map for the
 * City PvP island: open building-free central square plaza, ring boulevard + 4 cardinal avenues
 * with crosswalks & lane stripes, clean sidewalks, and green outer city block lawns.
 */
export function createCityGroundTextures(
  maxAnisotropy: number,
  halfInner: number,
  plazaHalf: number,
): CityGroundTextureSet {
  const size = 1024;
  const worldSpan = halfInner * 2;
  const toPx = (worldCoord: number) => ((worldCoord + halfInner) / worldSpan) * size;
  const scaleLen = (worldLen: number) => (worldLen / worldSpan) * size;

  const albedo = document.createElement('canvas');
  albedo.width = size;
  albedo.height = size;
  const ctx = albedo.getContext('2d')!;

  const rough = document.createElement('canvas');
  rough.width = size;
  rough.height = size;
  const rCtx = rough.getContext('2d')!;

  // 1. Base outer sidewalk concrete promenade (#C9D2DF)
  ctx.fillStyle = '#C9D2DF';
  ctx.fillRect(0, 0, size, size);
  rCtx.fillStyle = 'rgb(198, 198, 198)';
  rCtx.fillRect(0, 0, size, size);

  // Subtle green city-block lawns inside the 4 outer quadrants (inset from waterfront & roads)
  const blockInner = 42.5;
  const blockOuter = halfInner - 4.5;
  const quadrants: Array<[number, number]> = [
    [-1, -1],
    [1, -1],
    [-1, 1],
    [1, 1],
  ];
  for (const [sx, sz] of quadrants) {
    // Main corner quadrant lawn pad
    const x0 = toPx(sx > 0 ? blockInner : -blockOuter);
    const x1 = toPx(sx > 0 ? blockOuter : -blockInner);
    const z0 = toPx(sz > 0 ? blockInner : -blockOuter);
    const z1 = toPx(sz > 0 ? blockOuter : -blockInner);
    const bw = Math.abs(x1 - x0);
    const bh = Math.abs(z1 - z0);
    const bx = Math.min(x0, x1);
    const bz = Math.min(z0, z1);

    // Light sidewalk curb rim around quadrant block
    ctx.fillStyle = '#B4C0D0';
    ctx.fillRect(bx - 4, bz - 4, bw + 8, bh + 8);

    // Clean cartoon green lawn pad
    ctx.fillStyle = '#62B85C';
    ctx.fillRect(bx, bz, bw, bh);
    rCtx.fillStyle = 'rgb(228, 228, 228)';
    rCtx.fillRect(bx, bz, bw, bh);

    // Also wing lawn pads between ring street (40..73.5) and cardinal avenues (10..39)
    const wingMin = 10.5;
    const wingMax = 38.5;
    // N/S Wing block
    const nwx0 = toPx(sx > 0 ? wingMin : -wingMax);
    const nwx1 = toPx(sx > 0 ? wingMax : -wingMin);
    const nwz0 = toPx(sz > 0 ? blockInner : -blockOuter);
    const nwz1 = toPx(sz > 0 ? blockOuter : -blockInner);
    const nbx = Math.min(nwx0, nwx1);
    const nbz = Math.min(nwz0, nwz1);
    const nbw = Math.abs(nwx1 - nwx0);
    const nbh = Math.abs(nwz1 - nwz0);
    ctx.fillStyle = '#B4C0D0';
    ctx.fillRect(nbx - 4, nbz - 4, nbw + 8, nbh + 8);
    ctx.fillStyle = '#62B85C';
    ctx.fillRect(nbx, nbz, nbw, nbh);
    rCtx.fillStyle = 'rgb(228, 228, 228)';
    rCtx.fillRect(nbx, nbz, nbw, nbh);

    // E/W Wing block
    const ewx0 = toPx(sx > 0 ? blockInner : -blockOuter);
    const ewx1 = toPx(sx > 0 ? blockOuter : -blockInner);
    const ewz0 = toPx(sz > 0 ? wingMin : -wingMax);
    const ewz1 = toPx(sz > 0 ? wingMax : -wingMin);
    const ebx = Math.min(ewx0, ewx1);
    const ebz = Math.min(ewz0, ewz1);
    const ebw = Math.abs(ewx1 - ewx0);
    const ebh = Math.abs(ewz1 - ewz0);
    ctx.fillStyle = '#B4C0D0';
    ctx.fillRect(ebx - 4, ebz - 4, ebw + 8, ebh + 8);
    ctx.fillStyle = '#62B85C';
    ctx.fillRect(ebx, ebz, ebw, ebh);
    rCtx.fillStyle = 'rgb(228, 228, 228)';
    rCtx.fillRect(ebx, ebz, ebw, ebh);
  }

  // 2. Asphalt Streets: Ring Boulevard (26..40) + 4 Cardinal Avenues (-7..+7)
  const roadOuter = 40;
  const avenueHalf = 7;

  const paintRoadRect = (wx0: number, wz0: number, wx1: number, wz1: number) => {
    const px = toPx(wx0);
    const pz = toPx(wz0);
    const pw = scaleLen(wx1 - wx0);
    const ph = scaleLen(wz1 - wz0);
    ctx.fillStyle = '#2E3545';
    ctx.fillRect(px, pz, pw, ph);
    rCtx.fillStyle = 'rgb(168, 168, 168)';
    rCtx.fillRect(px, pz, pw, ph);
  };

  // Ring Boulevard square shell
  paintRoadRect(-roadOuter, -roadOuter, roadOuter, roadOuter);
  // N-S Avenue spanning entire city island (stopping slightly inside seawall curb)
  paintRoadRect(-avenueHalf, -(halfInner - 3.0), avenueHalf, halfInner - 3.0);
  // E-W Avenue spanning entire city island
  paintRoadRect(-(halfInner - 3.0), -avenueHalf, halfInner - 3.0, avenueHalf);

  // Subtle bright lane edge lines on roads
  ctx.strokeStyle = 'rgba(232, 240, 255, 0.28)';
  ctx.lineWidth = 2;
  const ringMid = 33;
  const rMidMin = toPx(-ringMid);
  const rMidSpan = scaleLen(ringMid * 2);
  ctx.save();
  ctx.setLineDash([12, 10]);
  ctx.strokeStyle = 'rgba(244, 248, 255, 0.72)';
  ctx.lineWidth = 2.5;
  ctx.strokeRect(rMidMin, rMidMin, rMidSpan, rMidSpan);

  // Dashed lane lines down 4 cardinal avenues (outside central plaza)
  const centerPx = toPx(0);
  const drawDashLine = (x1: number, y1: number, x2: number, y2: number) => {
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();
  };
  drawDashLine(centerPx, toPx(-(halfInner - 4)), centerPx, toPx(-roadOuter - 1));
  drawDashLine(centerPx, toPx(roadOuter + 1), centerPx, toPx(halfInner - 4));
  drawDashLine(toPx(-(halfInner - 4)), centerPx, toPx(-roadOuter - 1), centerPx);
  drawDashLine(toPx(roadOuter + 1), centerPx, toPx(halfInner - 4), centerPx);
  ctx.restore();

  // Crisp White Crosswalk Stripes at the 4 avenue entrances
  ctx.fillStyle = '#F2F6FF';
  const cwStripeCount = 5;
  const cwStripeW = scaleLen(1.4);
  const cwStripeGap = scaleLen(1.4);
  const cwLen = scaleLen(4.0);
  const drawCrosswalkHoriz = (wz: number) => {
    const startX = toPx(-5.6);
    const py = toPx(wz) - cwLen * 0.5;
    for (let i = 0; i < cwStripeCount; i++) {
      ctx.fillRect(startX + i * (cwStripeW + cwStripeGap), py, cwStripeW, cwLen);
    }
  };
  const drawCrosswalkVert = (wx: number) => {
    const startZ = toPx(-5.6);
    const px = toPx(wx) - cwLen * 0.5;
    for (let i = 0; i < cwStripeCount; i++) {
      ctx.fillRect(px, startZ + i * (cwStripeW + cwStripeGap), cwLen, cwStripeW);
    }
  };
  drawCrosswalkHoriz(-roadOuter + 2.6);
  drawCrosswalkHoriz(roadOuter - 2.6);
  drawCrosswalkVert(-roadOuter + 2.6);
  drawCrosswalkVert(roadOuter - 2.6);

  // 3. Central Open Square Plaza (building-free PvP center!)
  const plazaMin = toPx(-plazaHalf);
  const plazaPxSpan = scaleLen(plazaHalf * 2);

  // Raised stone sidewalk border framing the central square
  ctx.fillStyle = '#AEB9CA';
  ctx.fillRect(plazaMin - 5, plazaMin - 5, plazaPxSpan + 10, plazaPxSpan + 10);

  // Warm crisp light stone plaza interior
  ctx.fillStyle = '#DFE5F0';
  ctx.fillRect(plazaMin, plazaMin, plazaPxSpan, plazaPxSpan);
  rCtx.fillStyle = 'rgb(148, 148, 148)';
  rCtx.fillRect(plazaMin, plazaMin, plazaPxSpan, plazaPxSpan);

  // Clean architectural tile grid lines inside the central square plaza
  ctx.strokeStyle = 'rgba(130, 146, 174, 0.34)';
  ctx.lineWidth = 1.25;
  const tileStep = 4; // 4m plaza tiles
  for (let w = -plazaHalf + tileStep; w < plazaHalf; w += tileStep) {
    const p = toPx(w);
    ctx.beginPath();
    ctx.moveTo(p, plazaMin);
    ctx.lineTo(p, plazaMin + plazaPxSpan);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(plazaMin, p);
    ctx.lineTo(plazaMin + plazaPxSpan, p);
    ctx.stroke();
  }

  // Subtle decorative inner square frame & center circle inlay (flush & clean for PvP)
  const insetPx = scaleLen(4.0);
  ctx.strokeStyle = '#97A8C2';
  ctx.lineWidth = 3;
  ctx.strokeRect(
    plazaMin + insetPx,
    plazaMin + insetPx,
    plazaPxSpan - insetPx * 2,
    plazaPxSpan - insetPx * 2,
  );
  ctx.beginPath();
  ctx.arc(centerPx, centerPx, scaleLen(7.5), 0, Math.PI * 2);
  ctx.fillStyle = '#CFD9E8';
  ctx.fill();
  ctx.lineWidth = 3;
  ctx.strokeStyle = '#8EA0BE';
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(centerPx, centerPx, scaleLen(2.6), 0, Math.PI * 2);
  ctx.fillStyle = '#B8C6DC';
  ctx.fill();

  // Subtle pixel lawn speckles on outer city blocks for tactile pixel-art depth
  for (let gx = 12; gx < size - 12; gx += 12) {
    for (let gz = 12; gz < size - 12; gz += 12) {
      if ((gx * 7 + gz * 13) % 5 === 0) {
        const px = ctx.getImageData(gx, gz, 1, 1).data;
        if (px[1] > px[0] + 35 && px[1] > px[2] + 35) {
          ctx.fillStyle = (gx + gz) % 24 === 0 ? '#74CC68' : '#50A44B';
          ctx.fillRect(gx, gz, 4, 4);
        }
      }
    }
  }

  const configure = (tex: THREE.CanvasTexture, isSrgb: boolean) => {
    if (isSrgb) tex.colorSpace = THREE.SRGBColorSpace;
    tex.magFilter = THREE.NearestFilter;
    tex.minFilter = THREE.LinearMipmapLinearFilter;
    tex.generateMipmaps = true;
    tex.wrapS = THREE.ClampToEdgeWrapping;
    tex.wrapT = THREE.ClampToEdgeWrapping;
    if (maxAnisotropy > 0) tex.anisotropy = maxAnisotropy;
    tex.needsUpdate = true;
    return tex;
  };

  const map = configure(new THREE.CanvasTexture(albedo), true);
  const roughnessMap = configure(new THREE.CanvasTexture(rough), false);

  return {
    map,
    roughnessMap,
    dispose: () => {
      map.dispose();
      roughnessMap.dispose();
    },
  };
}

/**
 * Crisp pixel-art building facade texture (painted concrete blocks + stepped sky glass
 * windows + pixel brick/ledge trim).
 */
export function createCityBuildingFacadeTextures(
  maxAnisotropy: number,
  wallHex: string,
  accentHex: string,
): {
  map: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
  dispose: () => void;
} {
  const size = 32;
  const aCanvas = document.createElement('canvas');
  aCanvas.width = size;
  aCanvas.height = size;
  const aCtx = aCanvas.getContext('2d')!;
  aCtx.imageSmoothingEnabled = false;

  const rCanvas = document.createElement('canvas');
  rCanvas.width = size;
  rCanvas.height = size;
  const rCtx = rCanvas.getContext('2d')!;
  rCtx.imageSmoothingEnabled = false;

  // Painted wall base + subtle pixel concrete blocks
  aCtx.fillStyle = wallHex;
  aCtx.fillRect(0, 0, size, size);
  aCtx.fillStyle = 'rgba(255, 255, 255, 0.06)';
  aCtx.fillRect(0, 1, size, 1);
  aCtx.fillRect(0, 17, size, 1);
  rCtx.fillStyle = 'rgb(196, 196, 196)';
  rCtx.fillRect(0, 0, size, size);

  // Floor separation ledge band
  aCtx.fillStyle = accentHex;
  aCtx.fillRect(0, 0, size, 2);
  aCtx.fillRect(0, 15, size, 2);

  // Two clean stylized pixel window rows (2 columns x 2 rows)
  const cols = [4, 18];
  const rows = [4, 19];
  const winW = 10;
  const winH = 9;

  for (const wx of cols) {
    for (const wy of rows) {
      // Frame border
      aCtx.fillStyle = accentHex;
      aCtx.fillRect(wx - 1, wy - 1, winW + 2, winH + 2);

      // Stepped pixel sky glass bands
      aCtx.fillStyle = '#7FD0FF';
      aCtx.fillRect(wx, wy, winW, 3);
      aCtx.fillStyle = '#4B9CE2';
      aCtx.fillRect(wx, wy + 3, winW, 4);
      aCtx.fillStyle = '#2F68A4';
      aCtx.fillRect(wx, wy + 7, winW, 2);

      // Crisp pixel window glint diagonal
      aCtx.fillStyle = 'rgba(255, 255, 255, 0.42)';
      aCtx.fillRect(wx + 2, wy + 1, 2, 2);
      aCtx.fillRect(wx + 1, wy + 3, 2, 3);
      aCtx.fillRect(wx + 1, wy + 6, 1, 2);

      // Glossy glass roughness
      rCtx.fillStyle = 'rgb(44, 44, 44)';
      rCtx.fillRect(wx, wy, winW, winH);
    }
  }

  const setup = (tex: THREE.CanvasTexture, isSrgb: boolean) => {
    if (isSrgb) tex.colorSpace = THREE.SRGBColorSpace;
    tex.magFilter = THREE.NearestFilter;
    tex.minFilter = THREE.LinearMipmapLinearFilter;
    tex.generateMipmaps = true;
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    if (maxAnisotropy > 0) tex.anisotropy = maxAnisotropy;
    tex.needsUpdate = true;
    return tex;
  };

  const map = setup(new THREE.CanvasTexture(aCanvas), true);
  const roughnessMap = setup(new THREE.CanvasTexture(rCanvas), false);

  return {
    map,
    roughnessMap,
    dispose: () => {
      map.dispose();
      roughnessMap.dispose();
    },
  };
}

/**
 * Lightweight animated cartoon ocean ShaderMaterial surrounding the City Plaza island.
 * Features bright turquoise shallow shore water, deeper cerulean sea, gentle animated sun
 * sparkles, and clean shoreline foam around the square city seawall perimeter.
 */
export function createStylizedOceanMaterial(islandHalfExtent: number): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uIslandHalf: { value: islandHalfExtent },
      uFogColor: { value: new THREE.Color(0xc2e0fa) },
      uFogNear: { value: 42 },
      uFogFar: { value: 215 },
    },
    vertexShader: /* glsl */ `
      varying vec3 vWorldPos;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uIslandHalf;
      uniform vec3 uFogColor;
      uniform float uFogNear;
      uniform float uFogFar;
      varying vec3 vWorldPos;

      float wavePattern(vec2 p, float t) {
        float w1 = sin(p.x * 0.24 + t * 1.15) * cos(p.y * 0.22 - t * 0.9);
        float w2 = sin((p.x + p.y) * 0.36 - t * 1.45);
        return w1 * 0.6 + w2 * 0.4;
      }

      void main() {
        // Snap world coordinates slightly into stylized pixel-art wave texels
        vec2 pRaw = vWorldPos.xz;
        vec2 p = floor(pRaw * 2.5) * 0.4;
        float boxDist = max(abs(p.x), abs(p.y)) - uIslandHalf;

        // Shallow turquoise near island seawall -> deeper vibrant ocean further out
        vec3 shallowCol = vec3(0.14, 0.72, 0.92);
        vec3 deepCol = vec3(0.08, 0.47, 0.80);
        float depthT = floor(smoothstep(0.0, 42.0, max(0.0, boxDist)) * 5.0 + 0.5) / 5.0;
        vec3 waterCol = mix(shallowCol, deepCol, depthT);

        // Stepped pixel wave shimmer bands
        float w = wavePattern(p, uTime);
        float highlight = step(0.56, w) * 0.16;
        waterCol += vec3(0.48, 0.88, 1.0) * highlight;

        // Crisp pixel shoreline foam hugging the island seawall
        float foamDist = 2.2 + floor(sin(uTime * 1.8 + (p.x + p.y) * 0.2) * 2.0) * 0.35;
        float foamEdge = step(max(0.0, boxDist), foamDist);
        waterCol = mix(waterCol, vec3(0.86, 0.96, 1.0), foamEdge * 0.62);

        // Soft distance fog blend into stylized horizon
        float distCam = length(cameraPosition - vWorldPos);
        float fogFactor = smoothstep(uFogNear, uFogFar, distCam);
        vec3 finalCol = mix(waterCol, uFogColor, fogFactor);

        gl_FragColor = vec4(finalCol, 1.0);
        #include <colorspace_fragment>
      }
    `,
  });
}
