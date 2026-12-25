import * as THREE from 'three';
import { toCreasedNormals } from 'three/addons/utils/BufferGeometryUtils.js';
import {
  EditableMeshData,
  EditSubMode,
  PrimitiveShapeType,
  QualityLevel,
  SceneObject,
  Vec3Tuple,
} from '@/types/scene';
import { createProceduralGeometry } from '@/lib/procedural-shapes';
import { isPrimitiveType, roundNum } from '@/lib/scene-helpers';
import {
  convertSmartBuilderToEditableMesh,
  isSmartBuilderType,
} from '@/lib/smart-builders';

export interface EditSupportInfo {
  editable: boolean;
  reason?: string;
}

export interface MeshEdge {
  index: number;
  key: string;
  a: number;
  b: number;
  faceIndices: number[];
}

/**
 * Determines whether a SceneObject can enter Edit Mode or be converted to an editable mesh.
 * Explicitly blocks generated trees and imported GLB models with clear plain-language messages.
 */
export function canEditObjectMesh(obj: SceneObject | null | undefined): EditSupportInfo {
  if (!obj) {
    return { editable: false, reason: 'Select a basic shape first.' };
  }
  if (obj.locked) {
    return { editable: false, reason: 'Unlock this object before editing its mesh.' };
  }
  if (obj.type === 'tree') {
    return {
      editable: false,
      reason: 'Edit Mode is blocked for generated trees because they use procedural branches and leaf cards. Use the Tree settings panel instead.',
    };
  }
  if (obj.type === 'glb') {
    return {
      editable: false,
      reason: 'Edit Mode is blocked for imported GLB models to preserve their original geometry and materials.',
    };
  }
  if (obj.type === 'nature') {
    return {
      editable: false,
      reason: 'Nature clusters are instanced groups. Adjust their density and spread in Object settings.',
    };
  }
  if (obj.type === 'text') {
    return {
      editable: false,
      reason: '3D text uses procedural glyph outlines. Edit its text depth in Object settings.',
    };
  }
  if (obj.type === 'svg' || obj.type === 'image') {
    return {
      editable: false,
      reason: 'Edit Mode works on basic shapes only. Use Object settings to adjust depth or transform.',
    };
  }
  if (isPrimitiveType(obj.type) || isSmartBuilderType(obj.type)) {
    return { editable: true };
  }
  return { editable: false, reason: 'This object type cannot be converted to an editable mesh.' };
}

export function cloneEditableMesh(mesh: EditableMeshData | undefined): EditableMeshData | undefined {
  if (!mesh) return undefined;
  return {
    positions: [...mesh.positions],
    faces: mesh.faces.map((f) => [...f]),
    ...(typeof mesh.smoothCreaseAngle === 'number' ? { smoothCreaseAngle: mesh.smoothCreaseAngle } : {}),
  };
}

export function serializeEditableMeshSignature(mesh: EditableMeshData | undefined): string {
  if (!mesh) return '';
  let hash = 2166136261;
  for (let i = 0; i < mesh.positions.length; i++) {
    const q = Math.round(mesh.positions[i] * 1000);
    hash ^= q;
    hash = Math.imul(hash, 16777619);
  }
  for (let f = 0; f < mesh.faces.length; f++) {
    const face = mesh.faces[f];
    hash ^= face.length + 101;
    hash = Math.imul(hash, 16777619);
    for (let j = 0; j < face.length; j++) {
      hash ^= face[j] + 17;
      hash = Math.imul(hash, 16777619);
    }
  }
  const smoothKey = typeof mesh.smoothCreaseAngle === 'number' ? `_s${mesh.smoothCreaseAngle}` : '';
  return `${mesh.positions.length / 3}v_${mesh.faces.length}f_${hash >>> 0}${smoothKey}`;
}

export function getVertexCount(mesh: EditableMeshData): number {
  return Math.floor(mesh.positions.length / 3);
}

export function getVertexPos(mesh: EditableMeshData, index: number): THREE.Vector3 {
  const i = index * 3;
  return new THREE.Vector3(mesh.positions[i] ?? 0, mesh.positions[i + 1] ?? 0, mesh.positions[i + 2] ?? 0);
}

export function setVertexPos(mesh: EditableMeshData, index: number, v: THREE.Vector3): void {
  const i = index * 3;
  if (i + 2 >= mesh.positions.length) return;
  mesh.positions[i] = roundNum(v.x, 4);
  mesh.positions[i + 1] = roundNum(v.y, 4);
  mesh.positions[i + 2] = roundNum(v.z, 4);
}

function edgeKey(a: number, b: number): string {
  return a < b ? `${a}_${b}` : `${b}_${a}`;
}

export function deriveMeshEdges(faces: number[][]): MeshEdge[] {
  const map = new Map<string, MeshEdge>();
  for (let fi = 0; fi < faces.length; fi++) {
    const face = faces[fi];
    const len = face.length;
    if (len < 2) continue;
    for (let i = 0; i < len; i++) {
      const a = face[i];
      const b = face[(i + 1) % len];
      if (a === b) continue;
      const key = edgeKey(a, b);
      const existing = map.get(key);
      if (existing) {
        if (!existing.faceIndices.includes(fi)) {
          existing.faceIndices.push(fi);
        }
      } else {
        map.set(key, {
          index: map.size,
          key,
          a: Math.min(a, b),
          b: Math.max(a, b),
          faceIndices: [fi],
        });
      }
    }
  }
  return Array.from(map.values());
}

function computeFaceNormal(mesh: EditableMeshData, face: number[]): THREE.Vector3 {
  const normal = new THREE.Vector3();
  if (face.length < 3) return new THREE.Vector3(0, 1, 0);
  const v0 = getVertexPos(mesh, face[0]);
  const e1 = new THREE.Vector3();
  const e2 = new THREE.Vector3();
  for (let i = 1; i < face.length - 1; i++) {
    e1.copy(getVertexPos(mesh, face[i])).sub(v0);
    e2.copy(getVertexPos(mesh, face[i + 1])).sub(v0);
    normal.add(new THREE.Vector3().crossVectors(e1, e2));
  }
  if (normal.lengthSq() < 1e-10) return new THREE.Vector3(0, 1, 0);
  return normal.normalize();
}

export function computeFaceCentroid(mesh: EditableMeshData, face: number[]): THREE.Vector3 {
  const c = new THREE.Vector3();
  if (face.length === 0) return c;
  for (const vi of face) {
    c.add(getVertexPos(mesh, vi));
  }
  return c.divideScalar(face.length);
}

/**
 * Clean welded quad/tri cube mesh (8 vertices, 6 quad faces).
 */
function buildCleanCubeMesh(): EditableMeshData {
  const s = 0.5;
  return {
    positions: [
      -s, -s, -s, // 0
       s, -s, -s, // 1
       s,  s, -s, // 2
      -s,  s, -s, // 3
      -s, -s,  s, // 4
       s, -s,  s, // 5
       s,  s,  s, // 6
      -s,  s,  s, // 7
    ],
    faces: [
      [4, 5, 6, 7], // front (+Z)
      [1, 0, 3, 2], // back (-Z)
      [5, 1, 2, 6], // right (+X)
      [0, 4, 7, 3], // left (-X)
      [7, 6, 2, 3], // top (+Y)
      [0, 1, 5, 4], // bottom (-Y)
    ],
  };
}

/**
 * Clean single-quad plane matching PlaneGeometry default orientation (+Z facing).
 */
function buildCleanPlaneMesh(): EditableMeshData {
  const s = 0.5;
  return {
    positions: [
      -s, -s, 0,
       s, -s, 0,
       s,  s, 0,
      -s,  s, 0,
    ],
    faces: [[0, 1, 2, 3]],
  };
}

/**
 * Clean welded prism wedge mesh (6 vertices, 5 faces).
 */
function buildCleanWedgeMesh(): EditableMeshData {
  const s = 0.5;
  return {
    positions: [
      -s, -s,  s, // 0 left front bottom
      -s, -s, -s, // 1 left back bottom
      -s,  s,  0, // 2 left apex
       s, -s,  s, // 3 right front bottom
       s, -s, -s, // 4 right back bottom
       s,  s,  0, // 5 right apex
    ],
    faces: [
      [0, 2, 1],       // left gable (-X)
      [3, 4, 5],       // right gable (+X)
      [0, 3, 5, 2],    // front slope
      [4, 1, 2, 5],    // back slope
      [1, 4, 3, 0],    // bottom
    ],
  };
}

/**
 * Welds vertices of any Three.js BufferGeometry into a clean EditableMeshData.
 * Keeps vertex counts compact so mobile touch editing feels crisp and effortless.
 */
export function weldBufferGeometry(geo: THREE.BufferGeometry): EditableMeshData {
  const posAttr = geo.getAttribute('position');
  if (!posAttr || posAttr.count === 0) {
    return buildCleanCubeMesh();
  }

  const indexAttr = geo.getIndex();
  const vertexMap = new Map<string, number>();
  const positions: number[] = [];

  const getWeldedIndex = (srcIdx: number): number => {
    const x = roundNum(posAttr.getX(srcIdx), 4);
    const y = roundNum(posAttr.getY(srcIdx), 4);
    const z = roundNum(posAttr.getZ(srcIdx), 4);
    const key = `${Math.round(x * 1000)}_${Math.round(y * 1000)}_${Math.round(z * 1000)}`;
    const existing = vertexMap.get(key);
    if (existing !== undefined) return existing;
    const nextIdx = positions.length / 3;
    vertexMap.set(key, nextIdx);
    positions.push(x, y, z);
    return nextIdx;
  };

  const triCount = indexAttr ? Math.floor(indexAttr.count / 3) : Math.floor(posAttr.count / 3);
  const faces: number[][] = [];
  const seenTri = new Set<string>();

  for (let t = 0; t < triCount; t++) {
    const i0 = indexAttr ? indexAttr.getX(t * 3) : t * 3;
    const i1 = indexAttr ? indexAttr.getX(t * 3 + 1) : t * 3 + 1;
    const i2 = indexAttr ? indexAttr.getX(t * 3 + 2) : t * 3 + 2;
    const a = getWeldedIndex(i0);
    const b = getWeldedIndex(i1);
    const c = getWeldedIndex(i2);
    if (a === b || b === c || c === a) continue;
    const sorted = [a, b, c].sort((m, n) => m - n).join('_');
    if (seenTri.has(sorted)) continue;
    seenTri.add(sorted);
    faces.push([a, b, c]);
  }

  if (faces.length === 0) return buildCleanCubeMesh();

  // Merge adjacent coplanar triangle pairs sharing a diagonal into clean quads
  const mesh: EditableMeshData = { positions, faces };
  return mergeCoplanarQuads(mesh);
}

function mergeCoplanarQuads(mesh: EditableMeshData): EditableMeshData {
  const used = new Set<number>();
  const normals = mesh.faces.map((f) => computeFaceNormal(mesh, f));
  const edges = deriveMeshEdges(mesh.faces);
  const outFaces: number[][] = [];

  for (const edge of edges) {
    if (edge.faceIndices.length !== 2) continue;
    const [f1Idx, f2Idx] = edge.faceIndices;
    if (used.has(f1Idx) || used.has(f2Idx)) continue;
    const f1 = mesh.faces[f1Idx];
    const f2 = mesh.faces[f2Idx];
    if (f1.length !== 3 || f2.length !== 3) continue;
    if (normals[f1Idx].dot(normals[f2Idx]) < 0.996) continue;

    // Find the vertex order in f1 where shared edge (a, b) is consecutive, and opposite vertex in f2
    const opp2 = f2.find((v) => v !== edge.a && v !== edge.b);
    if (opp2 === undefined) continue;

    let quad: number[] | null = null;
    for (let i = 0; i < 3; i++) {
      const u = f1[i];
      const v = f1[(i + 1) % 3];
      const w = f1[(i + 2) % 3];
      if ((u === edge.a && v === edge.b) || (u === edge.b && v === edge.a)) {
        quad = [u, opp2, v, w];
        break;
      }
    }
    if (!quad) continue;

    // Check quad convexity quickly via triangle winding consistency
    const nCheck = computeFaceNormal(mesh, quad);
    if (nCheck.dot(normals[f1Idx]) > 0.95) {
      used.add(f1Idx);
      used.add(f2Idx);
      outFaces.push(quad);
    }
  }

  for (let i = 0; i < mesh.faces.length; i++) {
    if (!used.has(i)) outFaces.push(mesh.faces[i]);
  }
  return { positions: mesh.positions, faces: outFaces };
}

function buildCleanCylinderMesh(radialSegments = 12): EditableMeshData {
  const geo = new THREE.CylinderGeometry(0.5, 0.5, 1, radialSegments, 1);
  const welded = weldBufferGeometry(geo);
  geo.dispose();
  return welded;
}

function buildCleanConeMesh(radialSegments = 12): EditableMeshData {
  const geo = new THREE.ConeGeometry(0.5, 1, radialSegments, 1);
  const welded = weldBufferGeometry(geo);
  geo.dispose();
  return welded;
}

/**
 * Converts a basic SceneObject primitive into a clean editable mesh saved in the project.
 * Already-editable objects return a clone of their saved mesh.
 */
export function convertObjectToEditableMesh(
  obj: SceneObject,
  quality: QualityLevel = 'low',
): EditableMeshData {
  if (obj.editableMesh) {
    return cloneEditableMesh(obj.editableMesh)!;
  }
  if (isSmartBuilderType(obj.type)) {
    return convertSmartBuilderToEditableMesh(obj);
  }
  const type = obj.type as PrimitiveShapeType;
  if (type === 'cube') return buildCleanCubeMesh();
  if (type === 'plane') return buildCleanPlaneMesh();
  if (type === 'ground' || type === 'water') {
    return {
      positions: [-0.5, 0, -0.5, 0.5, 0, -0.5, 0.5, 0, 0.5, -0.5, 0, 0.5],
      faces: [[0, 3, 2, 1]],
    };
  }
  if (type === 'wedge') return buildCleanWedgeMesh();
  if (type === 'cylinder') return buildCleanCylinderMesh(12);
  if (type === 'cone') return buildCleanConeMesh(12);

  // Use low segment count when converting curved primitives so vertex/edge handles remain easy to touch on phones
  const editQuality: QualityLevel = quality === 'high' ? 'low' : 'low';
  let geo: THREE.BufferGeometry;
  if (type === 'sphere') {
    geo = new THREE.SphereGeometry(0.5, 12, 8);
  } else if (type === 'torus') {
    geo = new THREE.TorusGeometry(0.38, 0.14, 8, 16);
  } else if (type === 'capsule') {
    geo = new THREE.CapsuleGeometry(0.32, 0.36, 4, 10);
  } else if (type === 'roundedBox') {
    geo = createProceduralGeometry('roundedBox', editQuality);
  } else {
    geo = createProceduralGeometry(type, editQuality);
  }
  const welded = weldBufferGeometry(geo);
  geo.dispose();
  return welded;
}

/**
 * Builds a Three.js BufferGeometry from EditableMeshData with crisp per-face normals
 * (or area-weighted smooth normals with sharp creases when smoothCreaseAngle is set)
 * and clean box-projected UVs so PBR textures/overrides map properly.
 */
export function buildGeometryFromEditableMesh(
  mesh: EditableMeshData,
  overrideShading?: 'flat' | 'smooth',
  overrideCreaseAngle?: number,
): THREE.BufferGeometry {
  const posList: number[] = [];
  const normList: number[] = [];
  const uvList: number[] = [];
  const useLegacySmooth =
    overrideShading === undefined &&
    typeof mesh.smoothCreaseAngle === 'number' &&
    Number.isFinite(mesh.smoothCreaseAngle) &&
    mesh.smoothCreaseAngle > 0;
  const useSmooth = useLegacySmooth;

  if (!useSmooth) {
    for (const face of mesh.faces) {
      if (face.length < 3) continue;
      const normal = computeFaceNormal(mesh, face);
      const ax = Math.abs(normal.x);
      const ay = Math.abs(normal.y);
      const az = Math.abs(normal.z);

      // Fan-triangulate convex polygon faces
      for (let i = 1; i < face.length - 1; i++) {
        const tri = [face[0], face[i], face[i + 1]];
        for (const vi of tri) {
          const vx = mesh.positions[vi * 3] ?? 0;
          const vy = mesh.positions[vi * 3 + 1] ?? 0;
          const vz = mesh.positions[vi * 3 + 2] ?? 0;
          posList.push(vx, vy, vz);
          normList.push(normal.x, normal.y, normal.z);

          // Simple triplanar UVs matching 1x1 world scale
          if (ay >= ax && ay >= az) {
            uvList.push(vx + 0.5, vz + 0.5);
          } else if (ax >= ay && ax >= az) {
            uvList.push(vz + 0.5, vy + 0.5);
          } else {
            uvList.push(vx + 0.5, vy + 0.5);
          }
        }
      }
    }
  } else {
    const faceCount = mesh.faces.length;
    const faceNormals: THREE.Vector3[] = new Array(faceCount);
    const faceAreaNormals: THREE.Vector3[] = new Array(faceCount);
    const vertCount = getVertexCount(mesh);
    const vertexFaces: number[][] = Array.from({ length: vertCount }, () => []);
    const e1 = new THREE.Vector3();
    const e2 = new THREE.Vector3();
    const triCross = new THREE.Vector3();

    for (let fi = 0; fi < faceCount; fi++) {
      const face = mesh.faces[fi];
      const areaVec = new THREE.Vector3();
      if (face.length >= 3) {
        const v0 = getVertexPos(mesh, face[0]);
        for (let i = 1; i < face.length - 1; i++) {
          e1.copy(getVertexPos(mesh, face[i])).sub(v0);
          e2.copy(getVertexPos(mesh, face[i + 1])).sub(v0);
          triCross.crossVectors(e1, e2);
          areaVec.add(triCross);
        }
        for (const vi of face) {
          if (vi >= 0 && vi < vertCount) vertexFaces[vi].push(fi);
        }
      }
      faceAreaNormals[fi] = areaVec;
      faceNormals[fi] =
        areaVec.lengthSq() > 1e-12 ? areaVec.clone().normalize() : new THREE.Vector3(0, 1, 0);
    }

    const cosCrease = Math.cos(
      THREE.MathUtils.degToRad(Math.max(1, Math.min(179, mesh.smoothCreaseAngle!))),
    );
    const accum = new THREE.Vector3();

    for (let fi = 0; fi < faceCount; fi++) {
      const face = mesh.faces[fi];
      if (face.length < 3) continue;
      const fn = faceNormals[fi];
      const ax = Math.abs(fn.x);
      const ay = Math.abs(fn.y);
      const az = Math.abs(fn.z);

      for (let i = 1; i < face.length - 1; i++) {
        const tri = [face[0], face[i], face[i + 1]];
        for (const vi of tri) {
          const vx = mesh.positions[vi * 3] ?? 0;
          const vy = mesh.positions[vi * 3 + 1] ?? 0;
          const vz = mesh.positions[vi * 3 + 2] ?? 0;
          posList.push(vx, vy, vz);

          accum.set(0, 0, 0);
          const adj = vi >= 0 && vi < vertCount ? vertexFaces[vi] : undefined;
          if (adj) {
            for (let k = 0; k < adj.length; k++) {
              const fj = adj[k];
              if (fj === fi || fn.dot(faceNormals[fj]) >= cosCrease) {
                accum.add(faceAreaNormals[fj]);
              }
            }
          }
          if (accum.lengthSq() > 1e-12) {
            accum.normalize();
          } else {
            accum.copy(fn);
          }
          normList.push(accum.x, accum.y, accum.z);

          if (ay >= ax && ay >= az) {
            uvList.push(vx + 0.5, vz + 0.5);
          } else if (ax >= ay && ax >= az) {
            uvList.push(vz + 0.5, vy + 0.5);
          } else {
            uvList.push(vx + 0.5, vy + 0.5);
          }
        }
      }
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(posList, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normList, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvList, 2));
  if (overrideShading === 'smooth') {
    const angleDeg =
      typeof overrideCreaseAngle === 'number' && Number.isFinite(overrideCreaseAngle)
        ? overrideCreaseAngle
        : typeof mesh.smoothCreaseAngle === 'number' && Number.isFinite(mesh.smoothCreaseAngle)
          ? mesh.smoothCreaseAngle
          : 35;
    const creased = toCreasedNormals(
      geo,
      THREE.MathUtils.degToRad(Math.max(1, Math.min(180, angleDeg))),
    );
    geo.dispose();
    creased.computeBoundingBox();
    creased.computeBoundingSphere();
    return creased;
  }
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
  return geo;
}

/**
 * Returns the unique vertex indices affected by the current sub-element selection.
 */
export function getSelectedVertexIndices(
  mesh: EditableMeshData,
  subMode: EditSubMode,
  selectedIndices: number[],
): number[] {
  const maxVert = getVertexCount(mesh);
  const set = new Set<number>();

  if (subMode === 'vertex') {
    for (const vi of selectedIndices) {
      if (vi >= 0 && vi < maxVert) set.add(vi);
    }
    return Array.from(set);
  }

  if (subMode === 'edge') {
    const edges = deriveMeshEdges(mesh.faces);
    for (const ei of selectedIndices) {
      const edge = edges[ei];
      if (!edge) continue;
      if (edge.a >= 0 && edge.a < maxVert) set.add(edge.a);
      if (edge.b >= 0 && edge.b < maxVert) set.add(edge.b);
    }
    return Array.from(set);
  }

  for (const fi of selectedIndices) {
    const face = mesh.faces[fi];
    if (!face) continue;
    for (const vi of face) {
      if (vi >= 0 && vi < maxVert) set.add(vi);
    }
  }
  return Array.from(set);
}

/**
 * Computes the local-space centroid of the selected vertices/edges/faces.
 */
export function computeSelectionCentroid(
  mesh: EditableMeshData,
  subMode: EditSubMode,
  selectedIndices: number[],
): THREE.Vector3 {
  const vertIds = getSelectedVertexIndices(mesh, subMode, selectedIndices);
  const c = new THREE.Vector3();
  if (vertIds.length === 0) return c;
  for (const vi of vertIds) {
    c.add(getVertexPos(mesh, vi));
  }
  return c.divideScalar(vertIds.length);
}

/**
 * Applies a local-space transform matrix relative to the selection centroid to selected vertices.
 */
export function applyTransformToMeshSelection(
  baseMesh: EditableMeshData,
  subMode: EditSubMode,
  selectedIndices: number[],
  pivotLocal: THREE.Vector3,
  deltaPosition: THREE.Vector3,
  deltaQuaternion: THREE.Quaternion,
  deltaScale: THREE.Vector3,
): EditableMeshData {
  const next = cloneEditableMesh(baseMesh)!;
  const vertIds = getSelectedVertexIndices(next, subMode, selectedIndices);
  if (vertIds.length === 0) return next;

  const p = new THREE.Vector3();
  for (const vi of vertIds) {
    p.copy(getVertexPos(next, vi)).sub(pivotLocal);
    p.multiply(deltaScale);
    p.applyQuaternion(deltaQuaternion);
    p.add(pivotLocal).add(deltaPosition);
    setVertexPos(next, vi, p);
  }
  return next;
}

/**
 * Simple move/rotate/scale helper for AI Agent tool calls.
 */
export function transformMeshSelectionSimple(
  baseMesh: EditableMeshData,
  subMode: EditSubMode,
  selectedIndices: number[],
  opts: {
    move?: Vec3Tuple;
    rotateDeg?: Vec3Tuple;
    scale?: Vec3Tuple;
  },
): EditableMeshData {
  const pivot = computeSelectionCentroid(baseMesh, subMode, selectedIndices);
  const dPos = new THREE.Vector3(opts.move?.[0] ?? 0, opts.move?.[1] ?? 0, opts.move?.[2] ?? 0);
  const dQuat = new THREE.Quaternion().setFromEuler(
    new THREE.Euler(
      THREE.MathUtils.degToRad(opts.rotateDeg?.[0] ?? 0),
      THREE.MathUtils.degToRad(opts.rotateDeg?.[1] ?? 0),
      THREE.MathUtils.degToRad(opts.rotateDeg?.[2] ?? 0),
      'XYZ',
    ),
  );
  const dScale = new THREE.Vector3(
    Math.max(0.05, opts.scale?.[0] ?? 1),
    Math.max(0.05, opts.scale?.[1] ?? 1),
    Math.max(0.05, opts.scale?.[2] ?? 1),
  );
  return applyTransformToMeshSelection(baseMesh, subMode, selectedIndices, pivot, dPos, dQuat, dScale);
}

/**
 * Extrudes the selected faces along their average normal, adding crisp connecting quad walls.
 */
export function extrudeFaces(
  baseMesh: EditableMeshData,
  selectedFaceIndices: number[],
  distance = 0.35,
): { mesh: EditableMeshData; nextSelectedFaces: number[] } {
  const validFaces = Array.from(
    new Set(selectedFaceIndices.filter((fi) => fi >= 0 && fi < baseMesh.faces.length)),
  );
  if (validFaces.length === 0) {
    return { mesh: baseMesh, nextSelectedFaces: [] };
  }

  const next = cloneEditableMesh(baseMesh)!;
  const selectedSet = new Set(validFaces);

  // Average normal of selected faces
  const avgNormal = new THREE.Vector3();
  for (const fi of validFaces) {
    avgNormal.add(computeFaceNormal(next, next.faces[fi]));
  }
  if (avgNormal.lengthSq() < 1e-8) avgNormal.set(0, 1, 0);
  else avgNormal.normalize();

  // Duplicate every vertex used by the selected faces
  const vertCloneMap = new Map<number, number>();
  for (const fi of validFaces) {
    for (const vi of next.faces[fi]) {
      if (vertCloneMap.has(vi)) continue;
      const orig = getVertexPos(next, vi);
      const moved = orig.addScaledVector(avgNormal, distance);
      const newIdx = getVertexCount(next);
      next.positions.push(roundNum(moved.x, 4), roundNum(moved.y, 4), roundNum(moved.z, 4));
      vertCloneMap.set(vi, newIdx);
    }
  }

  // Count directed edge occurrences inside selected faces to identify boundary edges
  const directedEdges: { a: number; b: number; count: number }[] = [];
  const dirKeyMap = new Map<string, number>();
  for (const fi of validFaces) {
    const face = next.faces[fi];
    for (let i = 0; i < face.length; i++) {
      const a = face[i];
      const b = face[(i + 1) % face.length];
      const revKey = `${b}_${a}`;
      const revIdx = dirKeyMap.get(revKey);
      if (revIdx !== undefined) {
        // Interior shared edge between two selected faces — no side wall needed
        directedEdges[revIdx].count += 1;
      } else {
        const key = `${a}_${b}`;
        dirKeyMap.set(key, directedEdges.length);
        directedEdges.push({ a, b, count: 1 });
      }
    }
  }

  // Replace selected faces with the newly extruded cap faces
  const nextSelectedFaces: number[] = [];
  for (const fi of validFaces) {
    const oldFace = next.faces[fi];
    next.faces[fi] = oldFace.map((vi) => vertCloneMap.get(vi)!);
    nextSelectedFaces.push(fi);
  }

  // Create side walls on every boundary edge
  for (const e of directedEdges) {
    if (e.count > 1) continue;
    const na = vertCloneMap.get(e.a);
    const nb = vertCloneMap.get(e.b);
    if (na === undefined || nb === undefined) continue;
    next.faces.push([e.a, e.b, nb, na]);
  }

  return { mesh: next, nextSelectedFaces };
}

/**
 * Insets selected faces toward their center, creating clean border quad rings.
 */
export function insetFaces(
  baseMesh: EditableMeshData,
  selectedFaceIndices: number[],
  amount = 0.22,
): { mesh: EditableMeshData; nextSelectedFaces: number[] } {
  const validFaces = Array.from(
    new Set(selectedFaceIndices.filter((fi) => fi >= 0 && fi < baseMesh.faces.length)),
  );
  if (validFaces.length === 0) {
    return { mesh: baseMesh, nextSelectedFaces: [] };
  }

  const clampedAmount = Math.max(0.04, Math.min(0.85, amount));
  const next = cloneEditableMesh(baseMesh)!;
  const nextSelectedFaces: number[] = [];

  for (const fi of validFaces) {
    const face = next.faces[fi];
    if (face.length < 3) continue;
    const centroid = computeFaceCentroid(next, face);
    const innerIndices: number[] = [];

    for (const vi of face) {
      const p = getVertexPos(next, vi);
      p.lerp(centroid, clampedAmount);
      const newIdx = getVertexCount(next);
      next.positions.push(roundNum(p.x, 4), roundNum(p.y, 4), roundNum(p.z, 4));
      innerIndices.push(newIdx);
    }

    // Replace original face with inner inset polygon
    next.faces[fi] = innerIndices;
    nextSelectedFaces.push(fi);

    // Add border quads connecting original outer ring to inner ring
    for (let i = 0; i < face.length; i++) {
      const a = face[i];
      const b = face[(i + 1) % face.length];
      const ia = innerIndices[i];
      const ib = innerIndices[(i + 1) % face.length];
      next.faces.push([a, b, ib, ia]);
    }
  }

  return { mesh: next, nextSelectedFaces };
}

/**
 * Removes unused orphaned vertices and remaps all face indices cleanly.
 */
function pruneUnusedVertices(mesh: EditableMeshData): EditableMeshData {
  const used = new Set<number>();
  for (const face of mesh.faces) {
    for (const vi of face) used.add(vi);
  }
  const remap = new Map<number, number>();
  const positions: number[] = [];
  const vertCount = getVertexCount(mesh);

  for (let oldIdx = 0; oldIdx < vertCount; oldIdx++) {
    if (!used.has(oldIdx)) continue;
    const newIdx = positions.length / 3;
    remap.set(oldIdx, newIdx);
    positions.push(
      mesh.positions[oldIdx * 3],
      mesh.positions[oldIdx * 3 + 1],
      mesh.positions[oldIdx * 3 + 2],
    );
  }

  const faces = mesh.faces
    .map((f) => f.map((vi) => remap.get(vi)!).filter((vi) => vi !== undefined))
    .filter((f) => f.length >= 3);

  return { positions, faces };
}

/**
 * Deletes the selected vertices, edges, or faces (along with incident faces for vertex/edge mode).
 * Prevents deleting the last remaining face of an object.
 */
export function deleteMeshSelection(
  baseMesh: EditableMeshData,
  subMode: EditSubMode,
  selectedIndices: number[],
): { mesh: EditableMeshData; error?: string } {
  if (selectedIndices.length === 0) {
    return { mesh: baseMesh, error: 'Nothing selected to delete.' };
  }

  const facesToDelete = new Set<number>();
  if (subMode === 'face') {
    for (const fi of selectedIndices) {
      if (fi >= 0 && fi < baseMesh.faces.length) facesToDelete.add(fi);
    }
  } else if (subMode === 'edge') {
    const edges = deriveMeshEdges(baseMesh.faces);
    for (const ei of selectedIndices) {
      const edge = edges[ei];
      if (!edge) continue;
      for (const fi of edge.faceIndices) facesToDelete.add(fi);
    }
  } else {
    const vertSet = new Set(selectedIndices);
    baseMesh.faces.forEach((face, fi) => {
      if (face.some((vi) => vertSet.has(vi))) {
        facesToDelete.add(fi);
      }
    });
  }

  if (facesToDelete.size === 0) {
    return { mesh: baseMesh, error: 'No matching geometry found to delete.' };
  }

  const remaining = baseMesh.faces.filter((_, fi) => !facesToDelete.has(fi));
  if (remaining.length === 0) {
    return {
      mesh: baseMesh,
      error: 'Cannot delete the last remaining face. Delete the object instead.',
    };
  }

  const pruned = pruneUnusedVertices({
    positions: [...baseMesh.positions],
    faces: remaining.map((f) => [...f]),
  });
  return { mesh: pruned };
}

export function summarizeEditableMesh(mesh: EditableMeshData) {
  return {
    vertexCount: getVertexCount(mesh),
    edgeCount: deriveMeshEdges(mesh.faces).length,
    faceCount: mesh.faces.length,
  };
}
