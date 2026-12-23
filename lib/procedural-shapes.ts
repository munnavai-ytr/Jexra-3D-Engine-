import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { PrimitiveShapeType, QualityLevel } from '@/types/scene';

/**
 * Normalizes a geometry so its bounding box sits tightly centered at (0,0,0)
 * inside a 1x1x1 unit envelope (resting flush on y=0 when position.y = scaleY / 2).
 */
function normalizeToUnitEnvelope(geo: THREE.BufferGeometry): THREE.BufferGeometry {
  geo.computeBoundingBox();
  const box = geo.boundingBox;
  if (!box) return geo;

  const size = new THREE.Vector3();
  const center = new THREE.Vector3();
  box.getSize(size);
  box.getCenter(center);

  geo.translate(-center.x, -center.y, -center.z);
  const maxDim = Math.max(size.x, size.y, size.z, 1e-4);
  const scale = 1 / maxDim;
  geo.scale(scale, scale, scale);
  geo.computeBoundingBox();
  geo.computeVertexNormals();
  return geo;
}

function createWedgeGeometry(): THREE.BufferGeometry {
  // Triangular roof prism with flat base at y=-0.5 and ridge running along X axis at y=+0.5
  const shape = new THREE.Shape();
  shape.moveTo(-0.5, -0.5);
  shape.lineTo(0.5, -0.5);
  shape.lineTo(0, 0.5);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 1,
    bevelEnabled: false,
    curveSegments: 1,
  });
  // Rotate so ridge runs along X axis (width = 1 along X, depth = 1 along Z, height = 1 along Y)
  geo.translate(0, 0, -0.5);
  geo.rotateY(Math.PI / 2);
  geo.computeBoundingBox();
  geo.computeVertexNormals();
  return geo;
}

function createTubeGeometry(quality: QualityLevel): THREE.BufferGeometry {
  const segs = quality === 'low' ? 16 : quality === 'medium' ? 24 : 32;
  const radSegs = quality === 'low' ? 8 : 12;
  // Smooth arch / pipe bend centered cleanly in the unit cube
  const curve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.42, -0.35, 0),
    new THREE.Vector3(-0.36, 0.16, 0),
    new THREE.Vector3(0, 0.36, 0),
    new THREE.Vector3(0.36, 0.16, 0),
    new THREE.Vector3(0.42, -0.35, 0),
  ]);
  const geo = new THREE.TubeGeometry(curve, segs, 0.11, radSegs, false);
  return normalizeToUnitEnvelope(geo);
}

function createFoliageGeometry(quality: QualityLevel): THREE.BufferGeometry {
  const detail = quality === 'low' ? 2 : quality === 'medium' ? 3 : 3;
  const base = new THREE.IcosahedronGeometry(0.5, detail);
  const pos = base.getAttribute('position');

  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    // Multi-lobed organic canopy silhouette
    const lobe1 = Math.sin(x * 7.2 + y * 5.1) * 0.11;
    const lobe2 = Math.cos(z * 6.4 - y * 4.8) * 0.09;
    const lobe3 = Math.sin((x + z) * 9.5) * 0.06;
    const bottomFlatten = y < -0.2 ? (y + 0.2) * 0.35 : 0;
    const factor = 1 + lobe1 + lobe2 + lobe3;
    pos.setXYZ(i, x * factor, y * (factor * 0.92) - bottomFlatten * 0.4, z * factor);
  }
  pos.needsUpdate = true;
  return normalizeToUnitEnvelope(base);
}

function createRockGeometry(quality: QualityLevel): THREE.BufferGeometry {
  const detail = quality === 'low' ? 1 : 2;
  const base = new THREE.IcosahedronGeometry(0.5, detail);
  const nonIndexed = base.toNonIndexed();
  base.dispose();
  const pos = nonIndexed.getAttribute('position');

  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const n1 = Math.sin(x * 5.7 + 1.1) * Math.cos(z * 4.9 - 0.7) * 0.16;
    const n2 = Math.cos(y * 6.3 + x * 3.8) * 0.11;
    const n3 = Math.sin(z * 8.1 + y * 2.7) * 0.06;
    const factor = 0.95 + n1 + n2 + n3;
    // Gently flatten underside so rocks sit solidly on ground
    const sy = y < -0.18 ? -0.18 + (y + 0.18) * 0.35 : y * 0.85;
    pos.setXYZ(i, x * factor * 1.05, sy * (0.95 + n2 * 0.5), z * factor * 0.92);
  }
  pos.needsUpdate = true;
  return normalizeToUnitEnvelope(nonIndexed);
}

export function createProceduralGeometry(
  type: PrimitiveShapeType,
  quality: QualityLevel,
): THREE.BufferGeometry {
  switch (type) {
    case 'cube':
      // Slightly rounded box edges by default so sunlight catches realistic bevel highlights
      return new RoundedBoxGeometry(1, 1, 1, quality === 'high' ? 3 : 2, 0.045);
    case 'roundedBox':
      return new RoundedBoxGeometry(1, 1, 1, quality === 'low' ? 2 : 4, 0.16);
    case 'sphere':
      return new THREE.SphereGeometry(
        0.5,
        quality === 'low' ? 20 : quality === 'medium' ? 32 : 44,
        quality === 'low' ? 14 : quality === 'medium' ? 22 : 30,
      );
    case 'cylinder':
      return new THREE.CylinderGeometry(
        0.5,
        0.5,
        1,
        quality === 'low' ? 18 : quality === 'medium' ? 28 : 36,
      );
    case 'cone':
      return new THREE.ConeGeometry(
        0.5,
        1,
        quality === 'low' ? 18 : quality === 'medium' ? 28 : 36,
      );
    case 'capsule':
      return new THREE.CapsuleGeometry(
        0.28,
        0.44,
        quality === 'low' ? 6 : 10,
        quality === 'low' ? 14 : 24,
      );
    case 'torus':
      return new THREE.TorusGeometry(
        0.36,
        0.14,
        quality === 'low' ? 12 : 18,
        quality === 'low' ? 24 : 40,
      );
    case 'wedge':
      return createWedgeGeometry();
    case 'tube':
      return createTubeGeometry(quality);
    case 'foliage':
      return createFoliageGeometry(quality);
    case 'rock':
      return createRockGeometry(quality);
    case 'plane':
      return new THREE.PlaneGeometry(1, 1);
    case 'ground': {
      // Sharp-cornered flat rectangular ground surface lying in XZ plane (+Y normal), zero rounding or gaps
      const geo = new THREE.PlaneGeometry(1, 1, 1, 1);
      geo.rotateX(-Math.PI / 2);
      return geo;
    }
    case 'water': {
      // Sharp-cornered flat water surface lying in XZ plane (+Y normal); subdivided on Med/High for gentle vertex waves
      const segs = quality === 'low' ? 1 : quality === 'medium' ? 24 : 40;
      const geo = new THREE.PlaneGeometry(1, 1, segs, segs);
      geo.rotateX(-Math.PI / 2);
      return geo;
    }
  }
}
