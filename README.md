# auto-rig-web

[![CI](https://github.com/n1khy/auto-rig-web/actions/workflows/ci.yml/badge.svg)](https://github.com/n1khy/auto-rig-web/actions/workflows/ci.yml)
[![Studio](https://img.shields.io/badge/Live%20Studio-GitHub%20Pages-0a84ff.svg)](https://n1khy.github.io/auto-rig-web/)
[![License: Apache 2.0](https://img.shields.io/badge/License-Apache_2.0-blue.svg)](LICENSE)

Browser-local character rigging for Three.js using a Web Worker, optional `onnxruntime-web` joint inference with procedural fallback, inverse-distance skin weighting, and a CCDIK solver. **Zero uploads** — everything runs locally in the browser, including the drag-and-drop `.glb` → rigged `.glb` studio.

## Status

Early library (`0.1.0`). When no `.onnx` model is available at `modelPath`, the worker falls back to procedural bipedal joint placement from the mesh bounding box.

## Install

```bash
npm install auto-rig-web three
```

Peer dependency: `three >= 0.160.0`. Runtime dependency: `onnxruntime-web ^1.18.0`. Node `>= 20` is required for building/testing.

## Usage

```ts
import * as THREE from 'three';
import { AutoRigger, JointType } from 'auto-rig-web';

const rigger = new AutoRigger({
  modelPath: '/models/joint_estimator_v1.onnx', // optional; falls back to procedural joints
  ikIterations: 15,
  skinningFalloff: 2.0,
});

await rigger.init();

const skinnedMesh = await rigger.rig(staticMesh);
scene.add(skinnedMesh);

rigger.setIKTarget({
  joint: JointType.Head,
  position: new THREE.Vector3(0, 1.8, 0.2),
  influence: 1.0,
});

function animate() {
  requestAnimationFrame(animate);
  rigger.animate();
  renderer.render(scene, camera);
}
animate();
```

See [examples/basic-usage.html](examples/basic-usage.html) for a standalone Three.js browser example.

## Exported API

All exports come from `src/index.ts`:

### Pipeline & Rigging

- `AutoRigger` (also aliased as `RiggingEngine`)
  - `new AutoRigger(options?: RiggingOptions)`
  - `init(): Promise<void>` — spawns the rigging Web Worker (`src/worker/rigWorker.ts`) and attempts to load `options.modelPath`.
  - `rig(mesh: THREE.Mesh): Promise<THREE.SkinnedMesh>` (alias: `autoRig(mesh)`) — transfers vertex positions using `SharedArrayBuffer` when `crossOriginIsolated` is true, or transferable `ArrayBuffer`s otherwise, then binds the returned skeleton and skin weights.
  - `setIKTarget(target: IKTarget): void`
  - `animate(): void` — runs the CCDIK solver against the most recently rigged skeleton.
- `MeshAnalyzer`
  - `bindSkeletonWithWeights(mesh, rig, skinIndicesArr, skinWeightsArr): THREE.SkinnedMesh`
- `ProceduralIK`
  - `new ProceduralIK(maxIterations = 15)`
  - `addTarget(target: IKTarget): void`
  - `solve(skeleton: THREE.Skeleton): void`
- `Rig`
  - `addBone(bone: Bone)`, `findBone(name: string)`, `getRootBones()`, `getBoneCount()`, `validateHierarchy()`
- `Skinning.computeBuffers(vertices, bones, options?)` — returns normalized, finite `Uint16Array` `skinIndices` and `Float32Array` `skinWeights` buffers clamped to `maxInfluences` (default `4`).

### Math & Geometry Helpers

- `Vec3` — `add`, `sub`, `multiplyScalar`, `dot`, `cross`, `length`, `normalize`, `lerp`, `distanceTo`, `clone`
- `Vertex` — `(position: Vec3, id: number)`
- `Bone` — `length`, `getDirection`, `addChild`, `removeChild`, `isRoot`, `isLeaf`, `getDescendants`
- `BoundingBox` — `fromVertices`, `fromPoints`, `expandByPoint`, `getCenter`, `getSize`, `containsPoint`
- `pointToSegmentDistance(p, v, w)`
- `HeatDiffusion.calculateWeights(distance, radius)`
- `WeightSolver.solve(vertices, bones, radius = 1.0)`
- `WeightSolver.solveBounded(vertices, bones, radius = 1.0, maxInfluences = 4)`

### Types

- `JointType` (19-joint bipedal enum: `Hips`, `Spine`, `Chest`, `Neck`, `Head`, `LeftShoulder`, `LeftArm`, `LeftForeArm`, `LeftHand`, `RightShoulder`, `RightArm`, `RightForeArm`, `RightHand`, `LeftUpLeg`, `LeftLeg`, `LeftFoot`, `RightUpLeg`, `RightLeg`, `RightFoot`)
- `Vector3D`, `Joint`, `SkeletonRig`, `RiggingOptions`, `IKTarget`

## Development

```bash
npm test           # vitest run
npm run typecheck  # tsc --noEmit
npm run build      # tsup src/index.ts src/worker/rigWorker.ts --format cjs,esm --dts
npm run build:app  # vite build app --base=./ --outDir=dist-app
```

## License

Apache-2.0 — see [LICENSE](LICENSE) and [NOTICE](NOTICE).
