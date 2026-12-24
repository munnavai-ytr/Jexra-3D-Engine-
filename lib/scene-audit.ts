import * as THREE from 'three';
import {
  SceneObject,
  SceneTerrain,
  WORLD_MAX_Y,
  WORLD_MIN_Y,
} from '@/types/scene';
import { roundNum, roundVec3 } from '@/lib/scene-helpers';
import {
  WaterFootprint,
  distanceToNearestWater,
  extractWaterFootprints,
  isPointInWater,
  sampleTerrainHeightAt,
} from '@/lib/terrain';

export interface DetachedGroupPartInfo {
  id: string;
  name: string;
  groupId: string;
}

export interface SceneAuditReport {
  clean: boolean;
  floatingCount: number;
  rocksInWaterCount: number;
  bareTreesCount: number;
  treeBlobsCount: number;
  fixedFloatingCount: number;
  fixedRocksInWaterCount: number;
  fixedBareTreesCount: number;
  removedTreeBlobsCount: number;
  detachedGroupPartsCount: number;
  detachedGroupParts: DetachedGroupPartInfo[];
  fixes: string[];
}

const AERIAL_NAME_RE =
  /\b(sun|moon|cloud|star|bird|airplane|aircraft|balloon|ufo|helicopter|drone|kite|comet|planet|lantern|butterfly)\b/i;

function isAerialObject(item: SceneObject, groundY: number): boolean {
  if (AERIAL_NAME_RE.test(item.name ?? '') || (item.groupId && AERIAL_NAME_RE.test(item.groupId))) {
    return item.position[1] > groundY + 3.0;
  }
  return false;
}

function getRelativeLuminance(hex: string): number {
  const m = /^#([0-9a-fA-F]{6})$/.exec(hex.trim());
  if (!m) return 0.5;
  const n = parseInt(m[1], 16);
  const r = ((n >> 16) & 255) / 255;
  const g = ((n >> 8) & 255) / 255;
  const b = (n & 255) / 255;
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function getObjectBottomAndTop(item: SceneObject): { bottomY: number; topY: number; halfW: number; halfD: number } {
  const px = item.position[0];
  const py = item.position[1];
  const pz = item.position[2];
  const sx = Math.abs(item.scale[0]);
  const sy = Math.abs(item.scale[1]);
  const sz = Math.abs(item.scale[2]);
  void px;
  void pz;

  if (item.type === 'tree') {
    const h = item.treeSize ?? 3.4;
    return {
      bottomY: py,
      topY: py + h * sy,
      halfW: Math.max(0.4, h * 0.18 * sx),
      halfD: Math.max(0.4, h * 0.18 * sz),
    };
  }
  if (item.type === 'nature') {
    const spread = item.natureSpread ?? 3.0;
    return {
      bottomY: py,
      topY: py + 0.8 * sy,
      halfW: spread * 0.5 * sx,
      halfD: spread * 0.5 * sz,
    };
  }
  if (item.type === 'glb') {
    return {
      bottomY: py,
      topY: py + 1.5 * sy,
      halfW: Math.max(0.5, 0.75 * sx),
      halfD: Math.max(0.5, 0.75 * sz),
    };
  }
  if (item.type === 'text') {
    const h = (item.textSize ?? 0.85) * sy;
    return {
      bottomY: py - h * 0.5,
      topY: py + h * 0.5,
      halfW: Math.max(0.6, h * 1.4),
      halfD: Math.max(0.15, (item.textDepth ?? 0.2) * sz),
    };
  }
  if (item.type === 'building') {
    const bw = Math.max(3, item.buildingParams?.width ?? 10) * sx;
    const bd = Math.max(3, item.buildingParams?.depth ?? 8) * sz;
    const h = (item.buildingParams?.floors ?? 2) * (item.buildingParams?.floorHeight ?? 3.1) * sy;
    return { bottomY: py, topY: py + h, halfW: bw * 0.5, halfD: bd * 0.5 };
  }
  if (item.type === 'castle') {
    const cw = Math.max(12, item.castleParams?.width ?? 24) * sx;
    const cd = Math.max(12, item.castleParams?.depth ?? 22) * sz;
    return { bottomY: py, topY: py + (item.castleParams?.towerHeight ?? 12) * sy, halfW: cw * 0.5, halfD: cd * 0.5 };
  }
  if (item.type === 'bridge' || item.type === 'road' || item.type === 'fence') {
    // Bridges span valleys/water and roads/fences conform to terrain per-sample
    return { bottomY: py, topY: py + 4 * sy, halfW: 2, halfD: 2 };
  }
  if (item.type === 'plane' || item.type === 'ground' || item.type === 'water') {
    return {
      bottomY: py - 0.02,
      topY: py + 0.02,
      halfW: sx * 0.5,
      halfD: sz * 0.5,
    };
  }
  if (item.type === 'torus') {
    const isLyingFlat = Math.abs(item.rotation[0]) < 0.45 && Math.abs(item.rotation[2]) < 0.45;
    const halfH = isLyingFlat ? Math.max(0.08, sy * 0.16) : sy * 0.5;
    return {
      bottomY: py - halfH,
      topY: py + halfH,
      halfW: sx * 0.5,
      halfD: sz * 0.5,
    };
  }
  if (item.type === 'rock') {
    const halfH = sy * 0.38;
    return {
      bottomY: py - halfH,
      topY: py + halfH,
      halfW: sx * 0.48,
      halfD: sz * 0.48,
    };
  }
  const halfH = sy * 0.5;
  return {
    bottomY: py - halfH,
    topY: py + halfH,
    halfW: sx * 0.5,
    halfD: sz * 0.5,
  };
}

function projectPointOutOfWater(
  x: number,
  z: number,
  waterBodies: readonly WaterFootprint[],
  extraDryMargin = 0.85,
): [number, number] | null {
  if (waterBodies.length === 0) return null;
  let nearest: WaterFootprint | null = null;
  let bestDist = Infinity;
  for (const w of waterBodies) {
    const dx = (x - w.x) * w.cosR - (z - w.z) * w.sinR;
    const dz = (x - w.x) * w.sinR + (z - w.z) * w.cosR;
    const normD = Math.hypot(dx / Math.max(0.5, w.halfW), dz / Math.max(0.5, w.halfD));
    if (normD < bestDist) {
      bestDist = normD;
      nearest = w;
    }
  }
  if (!nearest) return null;

  const angleOffset = ((Math.abs(Math.round(x * 7 + z * 13)) % 12) - 6) * 0.08;
  let dirX = x - nearest.x;
  let dirZ = z - nearest.z;
  const len = Math.hypot(dirX, dirZ);
  if (len < 0.05) {
    dirX = Math.cos(angleOffset);
    dirZ = Math.sin(angleOffset);
  } else {
    dirX /= len;
    dirZ /= len;
  }

  const maxSpan = Math.max(nearest.halfW, nearest.halfD) + extraDryMargin + 2.5;
  for (let r = 0.5; r <= maxSpan + 24; r += 0.6) {
    const cx = x + dirX * r;
    const cz = z + dirZ * r;
    if (Math.abs(cx) > 245 || Math.abs(cz) > 245) continue;
    if (!isPointInWater(cx, cz, waterBodies, extraDryMargin)) {
      return [roundNum(cx, 3), roundNum(cz, 3)];
    }
  }

  // Fallback cardinal directions if first ray went out of bounds
  const cardinals: [number, number][] = [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
    [0.707, 0.707],
    [-0.707, -0.707],
  ];
  for (const [cxDir, czDir] of cardinals) {
    for (let r = 2; r <= maxSpan + 28; r += 0.9) {
      const cx = nearest.x + cxDir * r;
      const cz = nearest.z + czDir * r;
      if (Math.abs(cx) > 245 || Math.abs(cz) > 245) continue;
      if (!isPointInWater(cx, cz, waterBodies, extraDryMargin)) {
        return [roundNum(cx, 3), roundNum(cz, 3)];
      }
    }
  }
  return null;
}

function findSupportSurfaceY(
  target: SceneObject,
  allObjects: readonly SceneObject[],
  terrain: SceneTerrain | undefined,
  waterBodies: readonly WaterFootprint[],
  excludedGroupId?: string,
): number {
  const terrainY = terrain?.enabled
    ? sampleTerrainHeightAt(terrain, target.position[0], target.position[2], waterBodies)
    : 0;
  let bestY = terrainY;
  const targetBounds = getObjectBottomAndTop(target);

  for (const other of allObjects) {
    if (other.id === target.id || other.hidden) continue;
    if (excludedGroupId && other.groupId === excludedGroupId) continue;
    if (
      other.type === 'water' ||
      other.material === 'water' ||
      other.type === 'tree' ||
      other.type === 'nature'
    ) {
      continue;
    }
    const ob = getObjectBottomAndTop(other);
    const dx = Math.abs(other.position[0] - target.position[0]);
    const dz = Math.abs(other.position[2] - target.position[2]);
    if (dx <= ob.halfW + targetBounds.halfW * 0.45 && dz <= ob.halfD + targetBounds.halfD * 0.45) {
      if (ob.topY <= targetBounds.bottomY + 0.16 && ob.topY > bestY) {
        bestY = ob.topY;
      }
    }
  }
  return bestY;
}

function isRockLikeItem(item: SceneObject): boolean {
  if (item.type === 'rock') return true;
  if (item.type === 'nature' && item.natureKind === 'rockCluster') return true;
  const nm = item.name ?? '';
  return (
    item.type === 'sphere' &&
    /\b(rock|boulder|stone|pebble)\b/i.test(nm) &&
    !/foundation|pillar|wall|bridge/i.test(nm)
  );
}

interface ObjectObb {
  center: THREE.Vector3;
  axes: [THREE.Vector3, THREE.Vector3, THREE.Vector3];
  half: [number, number, number];
}

const _obbEuler = new THREE.Euler(0, 0, 0, 'XYZ');
const _obbMatrix = new THREE.Matrix4();

function getObjectObb(item: SceneObject): ObjectObb {
  const px = item.position[0];
  const py = item.position[1];
  const pz = item.position[2];
  const sx = Math.max(0.01, Math.abs(item.scale[0]));
  const sy = Math.max(0.01, Math.abs(item.scale[1]));
  const sz = Math.max(0.01, Math.abs(item.scale[2]));

  let centerY = py;
  let hx = sx * 0.5;
  let hy = sy * 0.5;
  let hz = sz * 0.5;

  if (item.type === 'plane' || item.type === 'ground' || item.type === 'water') {
    hy = 0.04;
  } else if (item.type === 'torus') {
    const isLyingFlat = Math.abs(item.rotation[0]) < 0.45 && Math.abs(item.rotation[2]) < 0.45;
    if (isLyingFlat) {
      hy = Math.max(0.08, sy * 0.16);
    }
  } else if (item.type === 'rock') {
    hx = sx * 0.48;
    hy = sy * 0.38;
    hz = sz * 0.48;
  } else if (item.type === 'tree') {
    const h = item.treeSize ?? 3.4;
    centerY = py + h * sy * 0.5;
    hx = Math.max(0.4, h * 0.22 * sx);
    hy = h * sy * 0.5;
    hz = Math.max(0.4, h * 0.22 * sz);
  } else if (item.type === 'nature') {
    const spread = item.natureSpread ?? 3.0;
    centerY = py + 0.4 * sy;
    hx = spread * 0.5 * sx;
    hy = 0.4 * sy;
    hz = spread * 0.5 * sz;
  } else if (item.type === 'glb') {
    centerY = py + 0.75 * sy;
    hx = Math.max(0.5, 0.75 * sx);
    hy = 0.75 * sy;
    hz = Math.max(0.5, 0.75 * sz);
  } else if (item.type === 'text') {
    const h = (item.textSize ?? 0.85) * sy;
    hx = Math.max(0.6, h * 1.4);
    hy = h * 0.5;
    hz = Math.max(0.15, (item.textDepth ?? 0.2) * sz);
  } else if (item.type === 'building') {
    const bw = Math.max(3, item.buildingParams?.width ?? 10) * sx;
    const bd = Math.max(3, item.buildingParams?.depth ?? 8) * sz;
    const h = (item.buildingParams?.floors ?? 2) * (item.buildingParams?.floorHeight ?? 3.1) * sy;
    centerY = py + h * 0.5;
    hx = bw * 0.5;
    hy = h * 0.5;
    hz = bd * 0.5;
  } else if (item.type === 'castle') {
    const cw = Math.max(12, item.castleParams?.width ?? 24) * sx;
    const cd = Math.max(12, item.castleParams?.depth ?? 22) * sz;
    const h = (item.castleParams?.towerHeight ?? 12) * sy;
    centerY = py + h * 0.5;
    hx = cw * 0.5;
    hy = h * 0.5;
    hz = cd * 0.5;
  } else if (item.type === 'bridge' || item.type === 'road' || item.type === 'fence') {
    centerY = py + 2 * sy;
    hx = 2 * sx;
    hy = 2 * sy;
    hz = 2 * sz;
  }

  _obbEuler.set(item.rotation[0], item.rotation[1], item.rotation[2], 'XYZ');
  _obbMatrix.makeRotationFromEuler(_obbEuler);
  const ax = new THREE.Vector3();
  const ay = new THREE.Vector3();
  const az = new THREE.Vector3();
  _obbMatrix.extractBasis(ax, ay, az);
  ax.normalize();
  ay.normalize();
  az.normalize();

  return {
    center: new THREE.Vector3(px, centerY, pz),
    axes: [ax, ay, az],
    half: [hx, hy, hz],
  };
}

const _satDiff = new THREE.Vector3();
const _satCross = new THREE.Vector3();

function obbSeparatedOnAxis(a: ObjectObb, b: ObjectObb, axis: THREE.Vector3, tol: number): boolean {
  const lenSq = axis.lengthSq();
  if (lenSq < 1e-8) return false;
  const dist = Math.abs(_satDiff.dot(axis));
  const rA =
    (a.half[0] + tol) * Math.abs(a.axes[0].dot(axis)) +
    (a.half[1] + tol) * Math.abs(a.axes[1].dot(axis)) +
    (a.half[2] + tol) * Math.abs(a.axes[2].dot(axis));
  const rB =
    (b.half[0] + tol) * Math.abs(b.axes[0].dot(axis)) +
    (b.half[1] + tol) * Math.abs(b.axes[1].dot(axis)) +
    (b.half[2] + tol) * Math.abs(b.axes[2].dot(axis));
  return dist > rA + rB;
}

function areObbsTouching(a: ObjectObb, b: ObjectObb, tol = 0.03): boolean {
  _satDiff.subVectors(b.center, a.center);

  for (let i = 0; i < 3; i++) {
    if (obbSeparatedOnAxis(a, b, a.axes[i], tol)) return false;
  }
  for (let i = 0; i < 3; i++) {
    if (obbSeparatedOnAxis(a, b, b.axes[i], tol)) return false;
  }
  for (let i = 0; i < 3; i++) {
    for (let j = 0; j < 3; j++) {
      _satCross.crossVectors(a.axes[i], b.axes[j]);
      if (_satCross.lengthSq() > 1e-6) {
        _satCross.normalize();
        if (obbSeparatedOnAxis(a, b, _satCross, tol)) return false;
      }
    }
  }
  return true;
}

function findDetachedGroupParts(objects: readonly SceneObject[]): DetachedGroupPartInfo[] {
  const groups = new Map<string, SceneObject[]>();
  for (const obj of objects) {
    if (obj.hidden || !obj.groupId) continue;
    const arr = groups.get(obj.groupId) ?? [];
    arr.push(obj);
    groups.set(obj.groupId, arr);
  }

  const detached: DetachedGroupPartInfo[] = [];
  for (const [gid, members] of groups.entries()) {
    if (members.length < 2) continue;
    const obbs = members.map((m) => getObjectObb(m));
    for (let i = 0; i < members.length; i++) {
      let touchesAny = false;
      for (let j = 0; j < members.length; j++) {
        if (i === j) continue;
        if (areObbsTouching(obbs[i], obbs[j], 0.03)) {
          touchesAny = true;
          break;
        }
      }
      if (!touchesAny) {
        detached.push({
          id: members[i].id,
          name: members[i].name || members[i].id,
          groupId: gid,
        });
      }
    }
  }
  return detached;
}

/**
 * Post-build quality audit & automatic repair for open-world 3D scenes:
 * - Removes legacy ball foliage stacked over real trees
 * - Ensures trees have full green canopies (density, leaf size, branch count, non-black color)
 * - Moves rocks out of water onto dry shorelines and grounds them on terrain
 * - Grounds floating standalone objects & intact multi-part groups onto terrain or underlying surfaces
 * - Detects parts in a group that touch no other part in the same group (reported only, not auto-moved)
 */
export function auditAndFixScene(
  inputObjects: readonly SceneObject[],
  terrain: SceneTerrain | undefined,
  options?: { autoFix?: boolean },
): { objects: SceneObject[]; report: SceneAuditReport } {
  const autoFix = options?.autoFix !== false;
  const fixes: string[] = [];
  let work: SceneObject[] = inputObjects.map((o) => ({
    ...o,
    position: [...o.position],
    rotation: [...o.rotation],
    scale: [...o.scale],
  }));

  let treeBlobsCount = 0;
  let removedTreeBlobsCount = 0;
  let bareTreesCount = 0;
  let fixedBareTreesCount = 0;
  let rocksInWaterCount = 0;
  let fixedRocksInWaterCount = 0;
  let floatingCount = 0;
  let fixedFloatingCount = 0;

  const waterBodies = extractWaterFootprints(work);

  // 1. Detect & remove legacy ball-like `foliage` primitives placed over generated `tree` objects
  const trees = work.filter((o) => o.type === 'tree' && !o.hidden);
  if (trees.length > 0) {
    const blobIds = new Set<string>();
    for (const item of work) {
      if (item.type !== 'foliage') continue;
      const overlapsTree = trees.some((tree) => {
        const h = tree.treeSize ?? 3.4;
        const dist = Math.hypot(item.position[0] - tree.position[0], item.position[2] - tree.position[2]);
        return dist < Math.max(1.8, h * 0.55) && item.position[1] <= tree.position[1] + h * 1.45;
      });
      if (overlapsTree) {
        blobIds.add(item.id);
      }
    }
    treeBlobsCount = blobIds.size;
    if (treeBlobsCount > 0 && autoFix) {
      work = work.filter((o) => !blobIds.has(o.id));
      removedTreeBlobsCount = treeBlobsCount;
      fixes.push(`Removed ${removedTreeBlobsCount} legacy foliage blob(s) covering trees`);
    }
  }

  // 2. Check & fix bare / dark-skeleton trees and trees submerged in water
  for (const item of work) {
    if (item.type !== 'tree' || item.hidden) continue;
    const lum = getRelativeLuminance(item.color);
    const isDarkColor = item.color.toUpperCase() !== '#FFFFFF' && lum < 0.2;
    const isBare =
      (item.treeLeafDensity ?? 1) < 0.72 ||
      (item.treeLeafSize ?? 1) < 0.75 ||
      (item.treeBranchCount ?? 5) < 3 ||
      isDarkColor;

    if (isBare) {
      bareTreesCount++;
      if (autoFix) {
        if ((item.treeLeafDensity ?? 1) < 0.72) item.treeLeafDensity = 1.05;
        if ((item.treeLeafSize ?? 1) < 0.75) item.treeLeafSize = 1.05;
        if ((item.treeBranchCount ?? 5) < 3) item.treeBranchCount = 5;
        if (isDarkColor) {
          item.color = '#FFFFFF';
        }
        fixedBareTreesCount++;
        fixes.push(`Restored full canopy on "${item.name}"`);
      }
    }

    if (waterBodies.length > 0 && isPointInWater(item.position[0], item.position[2], waterBodies, 0.35)) {
      const drySpot = projectPointOutOfWater(item.position[0], item.position[2], waterBodies, 1.15);
      if (drySpot && autoFix) {
        const gy = terrain?.enabled
          ? sampleTerrainHeightAt(terrain, drySpot[0], drySpot[1], waterBodies)
          : 0;
        item.position = roundVec3([drySpot[0], gy - 0.03, drySpot[1]], 3);
        fixes.push(`Moved tree "${item.name}" out of water onto dry shore`);
      }
    }
  }

  // 3. Check & fix rocks inside water (move to nearest dry shoreline)
  if (waterBodies.length > 0) {
    for (const item of work) {
      if (item.hidden || !isRockLikeItem(item)) continue;
      const inWater = isPointInWater(item.position[0], item.position[2], waterBodies, 0.15);
      const { distMeters, nearestWaterY } = distanceToNearestWater(
        item.position[0],
        item.position[2],
        waterBodies,
      );
      const submerged = distMeters < 0.1 && item.position[1] < nearestWaterY + 0.04;
      if (inWater || submerged) {
        rocksInWaterCount++;
        if (autoFix) {
          const drySpot = projectPointOutOfWater(item.position[0], item.position[2], waterBodies, 0.65);
          if (drySpot) {
            const gy = terrain?.enabled
              ? sampleTerrainHeightAt(terrain, drySpot[0], drySpot[1], waterBodies)
              : Math.max(0, nearestWaterY + 0.12);
            const halfH = item.type === 'nature' ? 0 : getObjectBottomAndTop(item).topY - item.position[1];
            item.position = roundVec3(
              [
                drySpot[0],
                Math.max(WORLD_MIN_Y + 0.5, Math.min(WORLD_MAX_Y, gy + halfH * 0.72)),
                drySpot[1],
              ],
              3,
            );
            fixedRocksInWaterCount++;
            fixes.push(`Moved rock "${item.name}" from water to dry shoreline`);
          }
        }
      }
    }
  }

  // 4. Check & fix floating multi-part groups first (keeping parts aligned relative to each other)
  const groupedIds = new Map<string, SceneObject[]>();
  for (const item of work) {
    if (!item.groupId || item.hidden) continue;
    if (item.type === 'water' || item.type === 'ground' || item.type === 'plane' || item.material === 'water') {
      continue;
    }
    const arr = groupedIds.get(item.groupId) ?? [];
    arr.push(item);
    groupedIds.set(item.groupId, arr);
  }

  const fixedGroupIds = new Set<string>();
  for (const [gid, members] of groupedIds.entries()) {
    if (members.length === 0) continue;
    let groupMinY = Infinity;
    let lowestMember = members[0];
    let supportForLowest = 0;

    for (const m of members) {
      const b = getObjectBottomAndTop(m);
      if (b.bottomY < groupMinY) {
        groupMinY = b.bottomY;
        lowestMember = m;
      }
    }
    const terrainAtLowest = terrain?.enabled
      ? sampleTerrainHeightAt(terrain, lowestMember.position[0], lowestMember.position[2], waterBodies)
      : 0;
    if (isAerialObject(lowestMember, terrainAtLowest)) continue;
    if (/\b(bridge|pier|dock|jetty|viaduct)\b/i.test(gid)) continue;

    supportForLowest = findSupportSurfaceY(lowestMember, work, terrain, waterBodies, gid);
    const gap = groupMinY - supportForLowest;
    if (gap > 0.1 || (lowestMember.type === 'tree' && Math.abs(gap) > 0.12)) {
      floatingCount += members.length;
      if (autoFix) {
        const embed = lowestMember.type === 'tree' || lowestMember.type === 'nature' ? -0.03 : 0;
        const deltaY = supportForLowest + embed - groupMinY;
        for (const m of members) {
          m.position = roundVec3(
            [m.position[0], Math.max(WORLD_MIN_Y + 0.5, Math.min(WORLD_MAX_Y, m.position[1] + deltaY)), m.position[2]],
            3,
          );
        }
        fixedGroupIds.add(gid);
        fixedFloatingCount += members.length;
        fixes.push(`Grounded group "${gid}" (${members.length} part${members.length === 1 ? '' : 's'})`);
      }
    }
  }

  // 5. Check & fix ungrouped ground objects (trees, nature clusters, rocks, GLBs, primitives)
  for (const item of work) {
    if (item.hidden) continue;
    if (item.groupId && fixedGroupIds.has(item.groupId)) continue;
    if (item.groupId) continue; // grouped objects preserve intra-group offsets
    if (
      item.type === 'water' ||
      item.type === 'ground' ||
      item.type === 'plane' ||
      item.material === 'water'
    ) {
      continue;
    }

    const terrainY = terrain?.enabled
      ? sampleTerrainHeightAt(terrain, item.position[0], item.position[2], waterBodies)
      : 0;
    if (isAerialObject(item, terrainY)) continue;

    const bounds = getObjectBottomAndTop(item);
    const supportY = findSupportSurfaceY(item, work, terrain, waterBodies);
    const gap = bounds.bottomY - supportY;
    const isOrganic = item.type === 'tree' || item.type === 'nature' || item.type === 'rock';

    const needsGroundFix =
      gap > 0.08 || (isOrganic && gap < -0.25);

    if (needsGroundFix) {
      floatingCount++;
      if (autoFix) {
        const embed =
          item.type === 'tree' || item.type === 'nature'
            ? -0.03
            : item.type === 'rock'
              ? -Math.min(0.14, Math.abs(item.scale[1]) * 0.14)
              : 0;
        const deltaY = supportY + embed - bounds.bottomY;
        item.position = roundVec3(
          [
            item.position[0],
            Math.max(WORLD_MIN_Y + 0.5, Math.min(WORLD_MAX_Y, item.position[1] + deltaY)),
            item.position[2],
          ],
          3,
        );
        fixedFloatingCount++;
        fixes.push(`Grounded "${item.name}" onto surface (y=${roundNum(supportY, 2)})`);
      }
    }
  }

  // 6. Detect parts inside multi-part groups that touch no other part in their group (report only, do not auto-move)
  const detachedGroupParts = findDetachedGroupParts(work);
  const detachedGroupPartsCount = detachedGroupParts.length;

  const remainingIssues =
    (autoFix
      ? 0
      : floatingCount + rocksInWaterCount + bareTreesCount + treeBlobsCount) +
    detachedGroupPartsCount;

  return {
    objects: work,
    report: {
      clean:
        remainingIssues === 0 &&
        (fixedFloatingCount + fixedRocksInWaterCount + fixedBareTreesCount + removedTreeBlobsCount === 0 || autoFix),
      floatingCount,
      rocksInWaterCount,
      bareTreesCount,
      treeBlobsCount,
      fixedFloatingCount,
      fixedRocksInWaterCount,
      fixedBareTreesCount,
      removedTreeBlobsCount,
      detachedGroupPartsCount,
      detachedGroupParts,
      fixes,
    },
  };
}
