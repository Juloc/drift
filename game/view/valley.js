// Continue each bank into the painted valley. The top vertices are the exact
// boundary of the solid land. The last rows lose themselves in the haze.
export function valley(T, perimeter) {
  const pos = [], colors = [], indices = [];
  function row(at, h, phase) {
    const wave = (rate) => Math.sin(2 * Math.PI * phase / perimeter * Math.round(rate * perimeter / (2 * Math.PI)));
    const ripple = wave(0.13) + 0.55 * wave(0.37);
    const roll = 2.4 * wave(0.05) + 1.5 * wave(0.19);
    const points = [
      [0, h, 0x658153, 1],
      [4 + ripple, h - 2 + ripple, 0x486454, 1],
      [10 + roll, h - 7 + ripple * 2, 0x675779, 1],
      [16 + ripple, h - 14 + roll, 0x564762, 0.93],
      [23 + roll, h - 25 + roll * 1.5, 0x644d73, 0.62],
      [32 + ripple, h - 43 + roll, 0x755781, 0.18],
      [44, h - 66, 0x775679, 0]
    ];
    const start = pos.length / 3;
    for (const [d, y, tint, alpha] of points) {
      const p = at(d, y), c = new T.Color(tint);
      pos.push(p.x, p.y, p.z);
      colors.push(c.r, c.g, c.b, alpha);
    }
    return start;
  }

  const width = 7;
  function link(a, b) {
    for (let i = 0; i < width - 1; i++) {
      indices.push(a + i, b + i, a + i + 1, b + i, b + i + 1, a + i + 1);
    }
  }

  function addTo(parent) {
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
    g.setAttribute('color', new T.Float32BufferAttribute(colors, 4));
    g.setIndex(indices);
    g.computeVertexNormals();
    const m = new T.MeshLambertMaterial({ vertexColors: true, side: T.DoubleSide, transparent: true });
    ridgeMist(m);
    m.forceSinglePass = true;
    const mesh = new T.Mesh(g, m);
    mesh.name = 'valley';
    mesh.renderOrder = -10;
    parent.add(mesh);
    return mesh;
  }
  return { row, link, addTo };
}

// Far slopes sit in the shadow of the painted ridges. Keep the scene fog's
// density and weather colour, but avoid solid candy-pink silhouettes at sunset.
export function ridgeMist(material) {
  material.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace('#include <fog_fragment>', `
      #include <fog_fragment>
      #ifdef USE_FOG
        float depth = smoothstep(40., 155., vFogDepth);
        vec3 shadow = fogColor * vec3(.43,.48,.67);
        gl_FragColor.rgb = mix(gl_FragColor.rgb, shadow, depth * fogFactor * .86);
      #endif
    `);
  };
}
