import { describe, expect, it } from 'vitest';
import { Skinning } from '../src/core/Skinning';
import { Bone } from '../src/math/Bone';
import { Vec3 } from '../src/math/Vec3';
import { Vertex } from '../src/math/Vertex';

describe('Skinning', () => {
  const bones = [
    new Bone('root', new Vec3(0, 0, 0), new Vec3(0, 1, 0)),
    new Bone('spine', new Vec3(0, 1, 0), new Vec3(0, 2, 0)),
    new Bone('armL', new Vec3(0, 1.8, 0), new Vec3(-1, 1.8, 0)),
    new Bone('armR', new Vec3(0, 1.8, 0), new Vec3(1, 1.8, 0)),
    new Bone('head', new Vec3(0, 2, 0), new Vec3(0, 2.5, 0)),
  ];

  it('computes normalized 4-influence GPU buffers with no NaNs', () => {
    const vertices = [
      new Vertex(new Vec3(0, 0.2, 0.1), 0),
      new Vertex(new Vec3(0, 1.5, 0.05), 1),
      new Vertex(new Vec3(-0.8, 1.8, 0), 2),
    ];

    const buffers = Skinning.computeBuffers(vertices, bones, { radius: 0.75, maxInfluences: 4 });
    expect(buffers.vertexCount).toBe(3);
    expect(buffers.maxInfluences).toBe(4);
    expect(buffers.skinIndices.length).toBe(12);
    expect(buffers.skinWeights.length).toBe(12);

    for (let v = 0; v < 3; v++) {
      let sum = 0;
      for (let k = 0; k < 4; k++) {
        const w = buffers.skinWeights[v * 4 + k];
        expect(Number.isFinite(w)).toBe(true);
        expect(w).toBeGreaterThanOrEqual(0);
        sum += w;
      }
      expect(sum).toBeCloseTo(1.0, 5);
    }

    // Vertex near left arm must assign highest weight to armL (index 2)
    expect(buffers.skinIndices[2 * 4]).toBe(2);
  });

  it('throws on zero bones or invalid options', () => {
    const vertices = [new Vertex(new Vec3(0, 0, 0), 0)];
    expect(() => Skinning.computeBuffers(vertices, [])).toThrow(/zero bones/i);
    expect(() => Skinning.computeBuffers(vertices, bones, { radius: 0 })).toThrow(/radius/i);
    expect(() => Skinning.computeBuffers(vertices, bones, { maxInfluences: 0 })).toThrow(/maxInfluences/i);
  });

  it('returns empty typed arrays for zero vertices', () => {
    const buffers = Skinning.computeBuffers([], bones);
    expect(buffers.skinIndices.length).toBe(0);
    expect(buffers.skinWeights.length).toBe(0);
    expect(buffers.vertexCount).toBe(0);
  });
});
