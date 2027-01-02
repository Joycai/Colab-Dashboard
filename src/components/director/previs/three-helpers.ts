import * as THREE from 'three';

export interface ActivePrevisModel {
  name: string;
  url: string;
  format: 'glb' | 'gltf' | 'obj';
  sourceRelPath?: string;
}

export interface OutlinerItem {
  uuid: string;
  name: string;
  kind: 'model' | 'mannequin' | 'box' | 'standee';
}

export interface PrevisTransformReadout {
  x: number;
  y: number;
  z: number;
  ry: number;
  scale: number;
}

export const PREVIS_ASPECT_RATIOS: {
  id: string;
  label: string;
  ratio: number;
}[] = [
  { id: '16:9', label: '16:9', ratio: 16 / 9 },
  { id: '9:16', label: '9:16', ratio: 9 / 16 },
  { id: '4:3', label: '4:3', ratio: 4 / 3 },
  { id: '1:1', label: '1:1', ratio: 1 },
  { id: '2.39:1', label: '2.39:1', ratio: 2.39 },
];

export const PREVIS_FOCAL_LENGTHS = [24, 35, 50, 85] as const;

export function disposeObject3D(root: THREE.Object3D): void {
  root.traverse((child) => {
    if (
      child instanceof THREE.Mesh ||
      child instanceof THREE.Line ||
      child instanceof THREE.LineSegments ||
      child instanceof THREE.Points
    ) {
      child.geometry?.dispose();
      const materials = Array.isArray(child.material)
        ? child.material
        : [child.material];
      for (const mat of materials) {
        if (!mat) continue;
        for (const value of Object.values(mat)) {
          if (value instanceof THREE.Texture) {
            value.dispose();
          }
        }
        mat.dispose();
      }
    }
    if (child instanceof THREE.DirectionalLight && child.shadow?.map) {
      child.shadow.map.dispose();
    }
  });
}

export function createMannequinGroup(
  name: string,
  heightMeters: number,
  colorHex: number,
): THREE.Group {
  const scale = heightMeters / 1.7;
  const group = new THREE.Group();
  group.name = name;
  group.userData = { directorKind: 'mannequin', directorSelectable: true };

  const mat = new THREE.MeshStandardMaterial({
    color: colorHex,
    roughness: 0.6,
    metalness: 0.08,
  });

  const legGeo = new THREE.CylinderGeometry(
    0.065 * scale,
    0.055 * scale,
    0.78 * scale,
    12,
  );
  const leftLeg = new THREE.Mesh(legGeo, mat);
  leftLeg.position.set(-0.095 * scale, 0.39 * scale, 0);
  const rightLeg = new THREE.Mesh(legGeo, mat);
  rightLeg.position.set(0.095 * scale, 0.39 * scale, 0);

  const torso = new THREE.Mesh(
    new THREE.CapsuleGeometry(0.145 * scale, 0.34 * scale, 6, 12),
    mat,
  );
  torso.position.set(0, 1.07 * scale, 0);

  const head = new THREE.Mesh(
    new THREE.SphereGeometry(0.115 * scale, 16, 16),
    mat,
  );
  head.position.set(0, 1.56 * scale, 0);

  const armGeo = new THREE.CylinderGeometry(
    0.045 * scale,
    0.04 * scale,
    0.56 * scale,
    10,
  );
  const leftArm = new THREE.Mesh(armGeo, mat);
  leftArm.position.set(-0.22 * scale, 1.06 * scale, 0);
  const rightArm = new THREE.Mesh(armGeo, mat);
  rightArm.position.set(0.22 * scale, 1.06 * scale, 0);

  const nose = new THREE.Mesh(
    new THREE.ConeGeometry(0.045 * scale, 0.14 * scale, 8),
    new THREE.MeshStandardMaterial({ color: 0x38bdf8, emissive: 0x0c4a6e }),
  );
  nose.rotation.x = Math.PI / 2;
  nose.position.set(0, 1.56 * scale, 0.15 * scale);

  group.add(leftLeg, rightLeg, torso, head, leftArm, rightArm, nose);
  group.traverse((child) => {
    if (child instanceof THREE.Mesh) {
      child.castShadow = true;
      child.receiveShadow = true;
    }
  });
  return group;
}

export class RaycasterCompat {
  private raycaster = new THREE.Raycaster();
  private pointer = new THREE.Vector2();

  pick(
    ndcX: number,
    ndcY: number,
    camera: THREE.Camera,
    candidates: THREE.Object3D[],
  ): THREE.Object3D | null {
    this.pointer.set(ndcX, ndcY);
    this.raycaster.setFromCamera(this.pointer, camera);
    const hits = this.raycaster.intersectObjects(candidates, true);
    if (hits.length === 0) return null;
    let node: THREE.Object3D | null = hits[0].object;
    while (node) {
      if (node.userData?.directorSelectable && candidates.includes(node)) {
        return node;
      }
      node = node.parent;
    }
    return null;
  }
}
