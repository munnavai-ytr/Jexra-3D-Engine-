import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { PrimitiveShapeType, QualityLevel, ShapeParams } from '@/types/scene';

function clampNum(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function clampInt(v: number, min: number, max: number): number {
  return Math.round(clampNum(v, min, max));
}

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

function createTubeGeometry(quality: QualityLevel, shapeParams?: ShapeParams): THREE.BufferGeometry {
  const segs =
    shapeParams?.segments !== undefined
      ? clampInt(shapeParams.segments, 8, 48)
      : quality === 'low'
        ? 16
        : quality === 'medium'
          ? 24
          : 32;
  const radSegs = quality === 'low' ? 8 : 12;
  const tubeRadius =
    shapeParams?.holeSize !== undefined ? clampNum(shapeParams.holeSize, 0.04, 0.25) : 0.11;
  const peakY =
    shapeParams?.archCurve !== undefined ? clampNum(shapeParams.archCurve, 0.08, 0.55) : 0.36;
  // Smooth arch / pipe bend centered cleanly in the unit cube
  const curve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.42, -0.35, 0),
    new THREE.Vector3(-0.36, peakY * 0.45, 0),
    new THREE.Vector3(0, peakY, 0),
    new THREE.Vector3(0.36, peakY * 0.45, 0),
    new THREE.Vector3(0.42, -0.35, 0),
  ]);
  const geo = new THREE.TubeGeometry(curve, segs, tubeRadius, radSegs, false);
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
  shapeParams?: ShapeParams,
): THREE.BufferGeometry {
  switch (type) {
    case 'cube': {
      const r =
        shapeParams?.cornerRadius !== undefined
          ? clampNum(shapeParams.cornerRadius, 0, 0.35)
          : 0.045;
      if (r <= 0.005) {
        return new THREE.BoxGeometry(1, 1, 1);
      }
      return new RoundedBoxGeometry(1, 1, 1, quality === 'high' ? 3 : 2, r);
    }
    case 'roundedBox': {
      const r =
        shapeParams?.cornerRadius !== undefined
          ? clampNum(shapeParams.cornerRadius, 0, 0.35)
          : 0.16;
      if (r <= 0.005) {
        return new THREE.BoxGeometry(1, 1, 1);
      }
      return new RoundedBoxGeometry(1, 1, 1, quality === 'low' ? 2 : 4, r);
    }
    case 'sphere': {
      const segs =
        shapeParams?.segments !== undefined
          ? clampInt(shapeParams.segments, 8, 48)
          : quality === 'low'
            ? 20
            : quality === 'medium'
              ? 32
              : 44;
      const rings = Math.max(6, Math.round(segs * 0.7));
      return new THREE.SphereGeometry(0.5, segs, rings);
    }
    case 'cylinder': {
      const segs =
        shapeParams?.segments !== undefined
          ? clampInt(shapeParams.segments, 6, 48)
          : quality === 'low'
            ? 18
            : quality === 'medium'
              ? 28
              : 36;
      const topRatio =
        shapeParams?.topRatio !== undefined ? clampNum(shapeParams.topRatio, 0.05, 1.5) : 1;
      const openEnded = Boolean(shapeParams?.openEnded);
      return new THREE.CylinderGeometry(0.5 * topRatio, 0.5, 1, segs, 1, openEnded);
    }
    case 'cone': {
      const segs =
        shapeParams?.segments !== undefined
          ? clampInt(shapeParams.segments, 6, 48)
          : quality === 'low'
            ? 18
            : quality === 'medium'
              ? 28
              : 36;
      const openEnded = Boolean(shapeParams?.openEnded);
      return new THREE.ConeGeometry(0.5, 1, segs, 1, openEnded);
    }
    case 'capsule': {
      const segs =
        shapeParams?.segments !== undefined
          ? clampInt(shapeParams.segments, 8, 48)
          : quality === 'low'
            ? 14
            : 24;
      const radius =
        shapeParams?.holeSize !== undefined ? clampNum(shapeParams.holeSize, 0.08, 0.44) : 0.28;
      const length = Math.max(0.06, 1 - radius * 2);
      return new THREE.CapsuleGeometry(radius, length, quality === 'low' ? 6 : 10, segs);
    }
    case 'torus': {
      const tubeRadius =
        shapeParams?.holeSize !== undefined ? clampNum(shapeParams.holeSize, 0.04, 0.24) : 0.14;
      const majorRadius = Math.max(0.18, 0.5 - tubeRadius);
      const tubularSegs =
        shapeParams?.segments !== undefined
          ? clampInt(shapeParams.segments, 12, 48)
          : quality === 'low'
            ? 24
            : 40;
      return new THREE.TorusGeometry(
        majorRadius,
        tubeRadius,
        quality === 'low' ? 12 : 18,
        tubularSegs,
      );
    }
    case 'wedge':
      return createWedgeGeometry();
    case 'tube':
      return createTubeGeometry(quality, shapeParams);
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
