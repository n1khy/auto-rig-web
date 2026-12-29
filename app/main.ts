import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import {
  JointType,
  MeshAnalyzer,
  Skinning,
  Vec3,
  Vertex,
  buildProceduralBipedRig,
  buildRigBones,
} from '../src';

class AutoRigStudio {
  private scene = new THREE.Scene();
  private camera: THREE.PerspectiveCamera;
  private renderer: THREE.WebGLRenderer;
  private controls: OrbitControls;
  private analyzer = new MeshAnalyzer();

  private activeMesh: THREE.Mesh | null = null;
  private skinnedMesh: THREE.SkinnedMesh | null = null;
  private skeletonHelper: THREE.SkeletonHelper | null = null;
  private restRotations = new Map<string, THREE.Euler>();
  private modelName = 'sample-character';
  private showSkeleton = false;
  private testPoseActive = false;
  private clock = new THREE.Clock();

  private statusEl = document.getElementById('status')!;
  private vertsEl = document.getElementById('stat-verts')!;
  private bonesEl = document.getElementById('stat-bones')!;
  private timeEl = document.getElementById('stat-time')!;
  private rigBtn = document.getElementById('rig-btn') as HTMLButtonElement;
  private skeletonBtn = document.getElementById('skeleton-btn') as HTMLButtonElement;
  private poseBtn = document.getElementById('pose-btn') as HTMLButtonElement;
  private exportBtn = document.getElementById('export-btn') as HTMLButtonElement;
  private radiusInput = document.getElementById('radius-input') as HTMLInputElement;
  private radiusValue = document.getElementById('radius-value')!;
  private dropOverlay = document.getElementById('drop-overlay')!;

  constructor() {
    const container = document.getElementById('viewport')!;
    this.camera = new THREE.PerspectiveCamera(40, container.clientWidth / container.clientHeight, 0.05, 100);
    this.camera.position.set(0, 1.45, 3.6);

    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(container.clientWidth, container.clientHeight);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    container.appendChild(this.renderer.domElement);

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.target.set(0, 0.95, 0);

    this.setupEnvironment();
    this.bindUI();
    this.loadSampleCharacter();
    this.animate();
  }

  private setupEnvironment() {
    this.scene.background = new THREE.Color('#09090b');

    const grid = new THREE.GridHelper(10, 20, 0x27272e, 0x16161b);
    this.scene.add(grid);

    const hemi = new THREE.HemisphereLight(0xf5f5f7, 0x18181f, 1.15);
    this.scene.add(hemi);

    const key = new THREE.DirectionalLight(0xffffff, 1.8);
    key.position.set(3, 5, 4);
    this.scene.add(key);

    const rim = new THREE.DirectionalLight(0x93c5fd, 0.7);
    rim.position.set(-4, 2.5, -3);
    this.scene.add(rim);
  }

  private bindUI() {
    document.getElementById('sample-btn')?.addEventListener('click', () => this.loadSampleCharacter());
    document.getElementById('file-input')?.addEventListener('change', (ev) => {
      const input = ev.target as HTMLInputElement;
      const file = input.files?.[0];
      if (file) this.loadGLBFile(file);
      input.value = '';
    });

    this.radiusInput.addEventListener('input', () => {
      this.radiusValue.textContent = Number(this.radiusInput.value).toFixed(2);
    });

    this.rigBtn.addEventListener('click', () => this.runAutoRig());
    this.skeletonBtn.addEventListener('click', () => this.toggleSkeleton());
    this.poseBtn.addEventListener('click', () => this.toggleTestPose());
    this.exportBtn.addEventListener('click', () => this.exportRiggedGLB());

    window.addEventListener('resize', () => {
      const container = document.getElementById('viewport')!;
      this.camera.aspect = container.clientWidth / container.clientHeight;
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(container.clientWidth, container.clientHeight);
    });

    // Drag & drop .glb / .gltf anywhere on the window
    let dragDepth = 0;
    window.addEventListener('dragenter', (ev) => {
      ev.preventDefault();
      dragDepth++;
      this.dropOverlay.hidden = false;
    });
    window.addEventListener('dragover', (ev) => ev.preventDefault());
    window.addEventListener('dragleave', () => {
      dragDepth = Math.max(0, dragDepth - 1);
      if (dragDepth === 0) this.dropOverlay.hidden = true;
    });
    window.addEventListener('drop', (ev) => {
      ev.preventDefault();
      dragDepth = 0;
      this.dropOverlay.hidden = true;
      const file = ev.dataTransfer?.files?.[0];
      if (file) this.loadGLBFile(file);
    });
  }

  private clearActiveModel() {
    if (this.skeletonHelper) {
      this.scene.remove(this.skeletonHelper);
      this.skeletonHelper.dispose();
      this.skeletonHelper = null;
    }
    if (this.skinnedMesh) {
      this.scene.remove(this.skinnedMesh);
      this.skinnedMesh.geometry.dispose();
      this.skinnedMesh = null;
    }
    if (this.activeMesh) {
      this.scene.remove(this.activeMesh);
      this.activeMesh.geometry.dispose();
      this.activeMesh = null;
    }
    this.restRotations.clear();
    this.showSkeleton = false;
    this.testPoseActive = false;
    this.skeletonBtn.textContent = 'Show Skeleton';
    this.poseBtn.textContent = 'Test Pose: Off';
    this.skeletonBtn.disabled = true;
    this.poseBtn.disabled = true;
    this.exportBtn.disabled = true;
    this.bonesEl.textContent = '—';
    this.timeEl.textContent = '—';
  }

  private loadSampleCharacter() {
    this.clearActiveModel();
    this.modelName = 'sample-character';

    const parts: THREE.BufferGeometry[] = [];
    const addPart = (geo: THREE.BufferGeometry, x: number, y: number, z: number, rz = 0) => {
      const g = geo.index ? geo.toNonIndexed() : geo.clone();
      g.rotateZ(rz);
      g.translate(x, y, z);
      g.computeVertexNormals();
      // Keep only position + normal so mergeGeometries never fails on UV mismatches
      for (const key of Object.keys(g.attributes)) {
        if (key !== 'position' && key !== 'normal') g.deleteAttribute(key);
      }
      parts.push(g);
    };

    // Simple T-pose articulated mannequin (meters, grounded at y = 0)
    addPart(new THREE.CapsuleGeometry(0.16, 0.34, 6, 12), 0, 1.18, 0); // torso
    addPart(new THREE.SphereGeometry(0.13, 14, 10), 0, 1.66, 0); // head
    addPart(new THREE.CapsuleGeometry(0.06, 0.52, 4, 8), 0.45, 1.32, 0, Math.PI / 2 - 0.12); // left arm
    addPart(new THREE.CapsuleGeometry(0.06, 0.52, 4, 8), -0.45, 1.32, 0, -Math.PI / 2 + 0.12); // right arm
    addPart(new THREE.CapsuleGeometry(0.075, 0.72, 4, 10), 0.12, 0.46, 0); // left leg
    addPart(new THREE.CapsuleGeometry(0.075, 0.72, 4, 10), -0.12, 0.46, 0); // right leg

    const merged = mergeGeometries(parts, false);
    if (!merged) {
      this.setStatus('Failed to generate sample geometry.');
      return;
    }

    const material = new THREE.MeshStandardMaterial({
      color: 0xd4d4dc,
      roughness: 0.48,
      metalness: 0.08,
    });
    this.activeMesh = new THREE.Mesh(merged, material);
    this.scene.add(this.activeMesh);
    this.fitCamera(this.activeMesh);

    const vCount = merged.attributes.position.count;
    this.vertsEl.textContent = vCount.toLocaleString();
    this.rigBtn.disabled = false;
    this.setStatus('Sample character loaded. Click Auto-Rig.');
  }

  private loadGLBFile(file: File) {
    if (!/\.(glb|gltf)$/i.test(file.name)) {
      this.setStatus('Unsupported file. Please choose a .glb or .gltf file.');
      return;
    }

    this.setStatus(`Loading ${file.name} locally…`);
    const url = URL.createObjectURL(file);
    const loader = new GLTFLoader();

    loader.load(
      url,
      (gltf) => {
        URL.revokeObjectURL(url);
        this.clearActiveModel();
        this.modelName = file.name.replace(/\.(glb|gltf)$/i, '');

        const geos: THREE.BufferGeometry[] = [];
        gltf.scene.updateMatrixWorld(true);
        gltf.scene.traverse((obj) => {
          if ((obj as THREE.Mesh).isMesh) {
            const m = obj as THREE.Mesh;
            const g = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone();
            g.applyMatrix4(m.matrixWorld);
            if (!g.attributes.normal) g.computeVertexNormals();
            for (const key of Object.keys(g.attributes)) {
              if (key !== 'position' && key !== 'normal') g.deleteAttribute(key);
            }
            geos.push(g);
          }
        });

        if (geos.length === 0) {
          this.setStatus('No meshes found in that file.');
          return;
        }

        const merged = mergeGeometries(geos, false);
        if (!merged) {
          this.setStatus('Could not merge meshes from file.');
          return;
        }

        // Ground model at y = 0 and normalize tall/tiny scenes around ~1.8m
        merged.computeBoundingBox();
        const box = merged.boundingBox!;
        const size = new THREE.Vector3();
        const center = new THREE.Vector3();
        box.getSize(size);
        box.getCenter(center);
        const maxDim = Math.max(size.x, size.y, size.z, 1e-4);
        const scale = 1.8 / maxDim;
        merged.translate(-center.x, -box.min.y, -center.z);
        merged.scale(scale, scale, scale);

        const material = new THREE.MeshStandardMaterial({
          color: 0xd4d4dc,
          roughness: 0.5,
          metalness: 0.08,
        });
        this.activeMesh = new THREE.Mesh(merged, material);
        this.scene.add(this.activeMesh);
        this.fitCamera(this.activeMesh);

        this.vertsEl.textContent = merged.attributes.position.count.toLocaleString();
        this.rigBtn.disabled = false;
        this.setStatus(`Loaded ${file.name}. Click Auto-Rig.`);
      },
      undefined,
      (err) => {
        URL.revokeObjectURL(url);
        this.setStatus(`Load failed: ${err instanceof Error ? err.message : 'invalid glTF file'}`);
      }
    );
  }

  private fitCamera(obj: THREE.Object3D) {
    const box = new THREE.Box3().setFromObject(obj);
    const center = new THREE.Vector3();
    const size = new THREE.Vector3();
    box.getCenter(center);
    box.getSize(size);
    const maxDim = Math.max(size.x, size.y, size.z, 1);
    this.controls.target.copy(center);
    this.camera.position.set(center.x, center.y + maxDim * 0.15, center.z + maxDim * 2.1);
    this.controls.update();
  }

  private runAutoRig() {
    if (!this.activeMesh) return;

    const t0 = performance.now();
    const posAttr = this.activeMesh.geometry.attributes.position;
    const positions = posAttr.array as Float32Array;
    const vertexCount = posAttr.count;

    const rig = buildProceduralBipedRig(positions);
    const bones = buildRigBones(rig);

    const vertices: Vertex[] = new Array(vertexCount);
    for (let i = 0; i < vertexCount; i++) {
      vertices[i] = new Vertex(
        new Vec3(positions[i * 3], positions[i * 3 + 1], positions[i * 3 + 2]),
        i
      );
    }

    const radius = Number(this.radiusInput.value);
    const { skinIndices, skinWeights } = Skinning.computeBuffers(vertices, bones, {
      radius,
      maxInfluences: 4,
    });

    if (this.skeletonHelper) {
      this.scene.remove(this.skeletonHelper);
      this.skeletonHelper.dispose();
    }
    if (this.skinnedMesh) {
      this.scene.remove(this.skinnedMesh);
      this.skinnedMesh.geometry.dispose();
    }

    this.skinnedMesh = this.analyzer.bindSkeletonWithWeights(
      this.activeMesh,
      rig,
      skinIndices,
      skinWeights
    );
    this.skinnedMesh.name = `${this.modelName}-rigged`;
    this.activeMesh.visible = false;
    this.scene.add(this.skinnedMesh);

    this.restRotations.clear();
    for (const b of this.skinnedMesh.skeleton.bones) {
      this.restRotations.set(b.name, b.rotation.clone());
    }

    this.skeletonHelper = new THREE.SkeletonHelper(this.skinnedMesh);
    this.skeletonHelper.visible = true;
    this.showSkeleton = true;
    this.scene.add(this.skeletonHelper);

    const elapsed = performance.now() - t0;
    this.bonesEl.textContent = String(this.skinnedMesh.skeleton.bones.length);
    this.timeEl.textContent = `${elapsed.toFixed(1)} ms`;
    this.skeletonBtn.disabled = false;
    this.skeletonBtn.textContent = 'Hide Skeleton';
    this.poseBtn.disabled = false;
    this.exportBtn.disabled = false;
    this.setStatus(`Rigged locally in ${elapsed.toFixed(1)} ms. Try Test Pose or Download.`);
  }

  private toggleSkeleton() {
    if (!this.skeletonHelper) return;
    this.showSkeleton = !this.showSkeleton;
    this.skeletonHelper.visible = this.showSkeleton;
    this.skeletonBtn.textContent = this.showSkeleton ? 'Hide Skeleton' : 'Show Skeleton';
  }

  private toggleTestPose() {
    if (!this.skinnedMesh) return;
    this.testPoseActive = !this.testPoseActive;
    this.poseBtn.textContent = this.testPoseActive ? 'Test Pose: On' : 'Test Pose: Off';
    if (!this.testPoseActive) {
      for (const b of this.skinnedMesh.skeleton.bones) {
        const rest = this.restRotations.get(b.name);
        if (rest) b.rotation.copy(rest);
      }
    }
  }

  private exportRiggedGLB() {
    if (!this.skinnedMesh) return;
    this.setStatus('Exporting rigged .glb…');
    const exporter = new GLTFExporter();
    exporter.parse(
      this.skinnedMesh,
      (result) => {
        if (!(result instanceof ArrayBuffer)) {
          this.setStatus('Export returned unexpected format.');
          return;
        }
        const blob = new Blob([result], { type: 'model/gltf-binary' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `${this.modelName}-rigged.glb`;
        a.click();
        URL.revokeObjectURL(url);
        this.setStatus(`Downloaded ${this.modelName}-rigged.glb (${(blob.size / 1024).toFixed(1)} KB).`);
      },
      (err) => {
        this.setStatus(`Export failed: ${err instanceof Error ? err.message : 'unknown error'}`);
      },
      { binary: true }
    );
  }

  private setStatus(msg: string) {
    this.statusEl.textContent = msg;
  }

  private animate = () => {
    requestAnimationFrame(this.animate);
    if (this.testPoseActive && this.skinnedMesh) {
      const t = this.clock.getElapsedTime();
      for (const b of this.skinnedMesh.skeleton.bones) {
        const rest = this.restRotations.get(b.name);
        if (!rest) continue;
        if (b.name === JointType.LeftArm) {
          b.rotation.z = rest.z + 0.35 + Math.sin(t * 2.4) * 0.28;
        } else if (b.name === JointType.RightArm) {
          b.rotation.z = rest.z - 0.15 - Math.sin(t * 2.4) * 0.12;
        } else if (b.name === JointType.Head) {
          b.rotation.y = rest.y + Math.sin(t * 1.1) * 0.22;
        } else if (b.name === JointType.Spine) {
          b.rotation.x = rest.x + Math.sin(t * 1.2) * 0.05;
        }
      }
    }
    this.controls.update();
    this.renderer.render(this.scene, this.camera);
  };
}

window.addEventListener('DOMContentLoaded', () => {
  new AutoRigStudio();
});
