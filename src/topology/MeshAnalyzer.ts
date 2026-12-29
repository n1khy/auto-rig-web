import * as THREE from 'three';
import { SkeletonRig, JointType } from '../types';

export class MeshAnalyzer {
  public bindSkeletonWithWeights(mesh: THREE.Mesh, rig: SkeletonRig, skinIndicesArr: Uint16Array, skinWeightsArr: Float32Array): THREE.SkinnedMesh {
    const geometry = mesh.geometry.clone();
    const { bones, rootBones } = this.createBones(rig);

    if (bones.length === 0) {
      throw new Error('[MeshAnalyzer] Skeleton rig contains zero bones.');
    }

    const posAttr = geometry.attributes.position;
    const expectedLen = posAttr ? posAttr.count * 4 : 0;
    if (expectedLen > 0 && (skinIndicesArr.length !== expectedLen || skinWeightsArr.length !== expectedLen)) {
      throw new Error(
        `[MeshAnalyzer] Skin buffer length mismatch: expected ${expectedLen}, got indices=${skinIndicesArr.length} weights=${skinWeightsArr.length}.`
      );
    }
    
    const skeleton = new THREE.Skeleton(bones);
    
    geometry.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(skinIndicesArr, 4));
    geometry.setAttribute('skinWeight', new THREE.Float32BufferAttribute(skinWeightsArr, 4));
    
    const skinnedMesh = new THREE.SkinnedMesh(geometry, mesh.material);
    const rootsToAdd = rootBones.length > 0 ? rootBones : [skeleton.bones[0]];
    for (const root of rootsToAdd) {
      skinnedMesh.add(root);
    }
    skinnedMesh.bind(skeleton);
    
    return skinnedMesh;
  }

  private createBones(rig: SkeletonRig): { bones: THREE.Bone[]; rootBones: THREE.Bone[] } {
    const boneMap = new Map<JointType, THREE.Bone>();
    const childSet = new Set<JointType>();

    for (const [type] of Object.entries(rig.joints)) {
      const bone = new THREE.Bone();
      bone.name = type;
      boneMap.set(type as JointType, bone);
    }

    for (const [parentType, children] of Object.entries(rig.hierarchy)) {
      const parentBone = boneMap.get(parentType as JointType);
      const parentJoint = rig.joints[parentType as JointType];
      if (!parentBone || !parentJoint) continue;

      if (parentType === JointType.Hips) {
        parentBone.position.set(parentJoint.position.x, parentJoint.position.y, parentJoint.position.z);
      }

      for (const childType of children) {
        const childBone = boneMap.get(childType);
        const childJoint = rig.joints[childType];
        if (!childBone || !childJoint) continue;

        childSet.add(childType);
        childBone.position.set(
          childJoint.position.x - parentJoint.position.x,
          childJoint.position.y - parentJoint.position.y,
          childJoint.position.z - parentJoint.position.z
        );
        
        parentBone.add(childBone);
      }
    }

    const rootBones = Array.from(boneMap.entries())
      .filter(([type]) => !childSet.has(type))
      .map(([, bone]) => bone);

    return { bones: Array.from(boneMap.values()), rootBones };
  }
}
