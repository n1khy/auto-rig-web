import { Bone } from '../math/Bone';
import { Vec3 } from '../math/Vec3';
import { Joint, JointType, SkeletonRig } from '../types';

export const BIPED_HIERARCHY: Record<JointType, JointType[]> = {
  [JointType.Hips]: [JointType.Spine, JointType.LeftUpLeg, JointType.RightUpLeg],
  [JointType.Spine]: [JointType.Chest],
  [JointType.Chest]: [JointType.Neck, JointType.LeftShoulder, JointType.RightShoulder],
  [JointType.Neck]: [JointType.Head],
  [JointType.Head]: [],
  [JointType.LeftShoulder]: [JointType.LeftArm],
  [JointType.LeftArm]: [JointType.LeftForeArm],
  [JointType.LeftForeArm]: [JointType.LeftHand],
  [JointType.LeftHand]: [],
  [JointType.RightShoulder]: [JointType.RightArm],
  [JointType.RightArm]: [JointType.RightForeArm],
  [JointType.RightForeArm]: [JointType.RightHand],
  [JointType.RightHand]: [],
  [JointType.LeftUpLeg]: [JointType.LeftLeg],
  [JointType.LeftLeg]: [JointType.LeftFoot],
  [JointType.LeftFoot]: [],
  [JointType.RightUpLeg]: [JointType.RightLeg],
  [JointType.RightLeg]: [JointType.RightFoot],
  [JointType.RightFoot]: [],
};

/**
 * Generates a 19-joint bipedal skeleton aligned to the axis-aligned bounding box
 * of a flat vertex position buffer (x, y, z triples).
 */
export function buildProceduralBipedRig(positions: Float32Array): SkeletonRig {
  const vertexCount = Math.floor(positions.length / 3);
  if (vertexCount === 0) {
    throw new Error('[ProceduralRig] Position buffer is empty.');
  }

  let minX = Infinity, minY = Infinity, minZ = Infinity;
  let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;

  for (let i = 0; i < vertexCount; i++) {
    const x = positions[i * 3 + 0];
    const y = positions[i * 3 + 1];
    const z = positions[i * 3 + 2];
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
    if (z < minZ) minZ = z;
    if (z > maxZ) maxZ = z;
  }

  const cx = (minX + maxX) * 0.5;
  const cz = (minZ + maxZ) * 0.5;
  const h = Math.max(maxY - minY, 1e-4);
  const w = Math.max(maxX - minX, h * 0.4);

  const coords: Record<JointType, { x: number; y: number; z: number }> = {
    [JointType.Hips]: { x: cx, y: minY + 0.52 * h, z: cz },
    [JointType.Spine]: { x: cx, y: minY + 0.62 * h, z: cz },
    [JointType.Chest]: { x: cx, y: minY + 0.74 * h, z: cz },
    [JointType.Neck]: { x: cx, y: minY + 0.83 * h, z: cz },
    [JointType.Head]: { x: cx, y: minY + 0.92 * h, z: cz },
    [JointType.LeftShoulder]: { x: cx + 0.08 * w, y: minY + 0.78 * h, z: cz },
    [JointType.LeftArm]: { x: cx + 0.2 * w, y: minY + 0.75 * h, z: cz },
    [JointType.LeftForeArm]: { x: cx + 0.34 * w, y: minY + 0.72 * h, z: cz },
    [JointType.LeftHand]: { x: cx + 0.46 * w, y: minY + 0.7 * h, z: cz },
    [JointType.RightShoulder]: { x: cx - 0.08 * w, y: minY + 0.78 * h, z: cz },
    [JointType.RightArm]: { x: cx - 0.2 * w, y: minY + 0.75 * h, z: cz },
    [JointType.RightForeArm]: { x: cx - 0.34 * w, y: minY + 0.72 * h, z: cz },
    [JointType.RightHand]: { x: cx - 0.46 * w, y: minY + 0.7 * h, z: cz },
    [JointType.LeftUpLeg]: { x: cx + 0.1 * w, y: minY + 0.48 * h, z: cz },
    [JointType.LeftLeg]: { x: cx + 0.11 * w, y: minY + 0.25 * h, z: cz },
    [JointType.LeftFoot]: { x: cx + 0.11 * w, y: minY + 0.04 * h, z: cz + 0.03 * h },
    [JointType.RightUpLeg]: { x: cx - 0.1 * w, y: minY + 0.48 * h, z: cz },
    [JointType.RightLeg]: { x: cx - 0.11 * w, y: minY + 0.25 * h, z: cz },
    [JointType.RightFoot]: { x: cx - 0.11 * w, y: minY + 0.04 * h, z: cz + 0.03 * h },
  };

  const joints = {} as Record<JointType, Joint>;
  for (const type of Object.values(JointType)) {
    joints[type] = { type, position: coords[type], confidence: 1.0 };
  }

  return { joints, hierarchy: BIPED_HIERARCHY };
}

/**
 * Converts a SkeletonRig into Bone segments aligned with Object.keys(rig.joints)
 * so skin indices match the order produced by MeshAnalyzer.bindSkeletonWithWeights.
 */
export function buildRigBones(rig: SkeletonRig): Bone[] {
  const parentMap = new Map<JointType, JointType>();
  for (const [parent, children] of Object.entries(rig.hierarchy)) {
    for (const child of children) {
      parentMap.set(child, parent as JointType);
    }
  }

  const types = Object.keys(rig.joints) as JointType[];
  return types.map((type) => {
    const joint = rig.joints[type];
    const children = rig.hierarchy[type] ?? [];
    const head = new Vec3(joint.position.x, joint.position.y, joint.position.z);

    if (children.length > 0) {
      const childJoint = rig.joints[children[0]];
      const tail = new Vec3(childJoint.position.x, childJoint.position.y, childJoint.position.z);
      return new Bone(type, head, tail);
    }

    const parentType = parentMap.get(type);
    if (parentType) {
      const p = rig.joints[parentType].position;
      const dx = head.x - p.x;
      const dy = head.y - p.y;
      const dz = head.z - p.z;
      const tail = new Vec3(head.x + dx * 0.45, head.y + dy * 0.45, head.z + dz * 0.45);
      return new Bone(type, head, tail);
    }

    return new Bone(type, head, new Vec3(head.x, head.y + 0.1, head.z));
  });
}
