import { Bone } from '../math/Bone';
import { Vertex } from '../math/Vertex';
import { WeightSolver } from '../math/WeightSolver';

export interface SkinningOptions {
  /** Falloff radius passed to heat-diffusion weighting. Must be > 0. */
  radius?: number;
  /** Maximum bone influences per vertex (GPU WebGL/WebGPU shaders expect 4). */
  maxInfluences?: number;
}

export interface SkinningBuffers {
  /** Flat Uint16Array of length `vertexCount * maxInfluences`. */
  readonly skinIndices: Uint16Array;
  /** Flat Float32Array of length `vertexCount * maxInfluences`, normalized per vertex. */
  readonly skinWeights: Float32Array;
  readonly vertexCount: number;
  readonly maxInfluences: number;
}

/**
 * High-level skin weight buffer generator for Three.js `SkinnedMesh`.
 * Clamps influences per vertex, eliminates NaN/Inf values, and guarantees
 * each weighted vertex sums to 1.0.
 */
export class Skinning {
  static computeBuffers(
    vertices: Vertex[],
    bones: Bone[],
    options: SkinningOptions = {}
  ): SkinningBuffers {
    if (bones.length === 0) {
      throw new Error('[Skinning] Cannot compute weights with zero bones.');
    }

    const radius = options.radius ?? 1.0;
    const maxInfluences = options.maxInfluences ?? 4;

    if (!Number.isFinite(radius) || radius <= 0) {
      throw new Error(`[Skinning] Invalid radius: ${radius}. Expected a finite number > 0.`);
    }
    if (!Number.isInteger(maxInfluences) || maxInfluences < 1) {
      throw new Error(`[Skinning] Invalid maxInfluences: ${maxInfluences}. Expected an integer >= 1.`);
    }

    const vertexCount = vertices.length;
    const skinIndices = new Uint16Array(vertexCount * maxInfluences);
    const skinWeights = new Float32Array(vertexCount * maxInfluences);

    if (vertexCount === 0) {
      return { skinIndices, skinWeights, vertexCount, maxInfluences };
    }

    const solved = WeightSolver.solveBounded(vertices, bones, radius, maxInfluences);

    for (let vIdx = 0; vIdx < vertexCount; vIdx++) {
      const vertex = vertices[vIdx];
      const influence = solved.get(vertex.id);
      const baseOffset = vIdx * maxInfluences;

      if (!influence) {
        skinIndices[baseOffset] = 0;
        skinWeights[baseOffset] = 1.0;
        continue;
      }

      let sum = 0;
      for (let k = 0; k < maxInfluences; k++) {
        const w = influence.weights[k] ?? 0;
        const safeW = Number.isFinite(w) && w > 0 ? w : 0;
        skinIndices[baseOffset + k] = influence.indices[k] ?? 0;
        skinWeights[baseOffset + k] = safeW;
        sum += safeW;
      }

      if (sum > 0) {
        for (let k = 0; k < maxInfluences; k++) {
          skinWeights[baseOffset + k] /= sum;
        }
      } else {
        // Fallback to primary bone so vertices never collapse to origin
        skinIndices[baseOffset] = 0;
        skinWeights[baseOffset] = 1.0;
      }
    }

    return { skinIndices, skinWeights, vertexCount, maxInfluences };
  }
}
