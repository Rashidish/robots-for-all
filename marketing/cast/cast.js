// Load a cast member (GLB from mhbuild.py) and give each part its material.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
const L = new GLTFLoader();
let NZ = null;
function noise() {
  if (NZ) return NZ;
  const s = 256,
    c = document.createElement('canvas');
  c.width = c.height = s;
  const x = c.getContext('2d'),
    im = x.createImageData(s, s);
  for (let i = 0; i < s * s; i++) {
    const v = 128 + (Math.random() - 0.5) * 60;
    im.data.set([v, v, v, 255], i * 4);
  }
  x.putImageData(im, 0, 0);
  NZ = new THREE.CanvasTexture(c);
  NZ.wrapS = NZ.wrapT = THREE.RepeatWrapping;
  NZ.repeat.set(40, 40);
  return NZ;
}
export function partMaterial(name) {
  const base = { vertexColors: true };
  if (name.startsWith('skin'))
    return new THREE.MeshPhysicalMaterial({
      ...base,
      roughness: 0.58,
      sheen: 0.35,
      sheenColor: new THREE.Color('#e0a585'),
      sheenRoughness: 0.6,
      specularIntensity: 0.35,
      specularColor: new THREE.Color('#ffe6d6'),
      emissive: new THREE.Color('#4a1a0c'),
      emissiveIntensity: 0.1,
      bumpMap: noise(),
      bumpScale: 0.15
    });
  if (name.startsWith('eye'))
    return new THREE.MeshPhysicalMaterial({
      ...base,
      roughness: 0.08,
      clearcoat: 1,
      clearcoatRoughness: 0.03
    });
  if (name.startsWith('hair'))
    return new THREE.MeshStandardMaterial({
      ...base,
      roughness: 0.85,
      bumpMap: noise(),
      bumpScale: 1.2
    });
  if (name.startsWith('knit'))
    return new THREE.MeshStandardMaterial({
      ...base,
      roughness: 0.95,
      bumpMap: noise(),
      bumpScale: 0.9
    });
  if (name.startsWith('shoes')) return new THREE.MeshStandardMaterial({ ...base, roughness: 0.45 });
  if (name.startsWith('lash'))
    return new THREE.MeshStandardMaterial({ ...base, roughness: 0.9, side: THREE.DoubleSide });
  return new THREE.MeshStandardMaterial({
    ...base,
    roughness: 0.82,
    bumpMap: noise(),
    bumpScale: 0.35,
    side: name.startsWith('skirt') ? THREE.DoubleSide : THREE.FrontSide
  });
}
export async function loadCast(url) {
  const g = await L.loadAsync(url);
  const root = g.scene;
  root.traverse((o) => {
    if (o.isMesh) {
      o.geometry.computeVertexNormals();
      o.material = partMaterial(o.name || o.parent?.name || '');
      o.castShadow = o.receiveShadow = true;
    }
  });
  let J;
  try {
    J = await (await fetch(url.replace('.glb', '.json'))).json();
  } catch {
    J = {}; // no joints file: props can't be placed, the character still loads
  }
  root.userData.J = J;
  return root;
}
