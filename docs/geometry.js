/* Geometric drawings only. Mapping an angle value to Hz is an editorial rule. */
const TAU = Math.PI * 2;
const PHI = (1 + Math.sqrt(5)) / 2;
const cache = new Map();

const round = value => Math.round(value * 1000) / 1000;
const add = (a, b) => a.map((value, i) => value + b[i]);
const sub = (a, b) => a.map((value, i) => value - b[i]);
const dot = (a, b) => a.reduce((sum, value, i) => sum + value * b[i], 0);
const cross = (a, b) => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0]
];
const norm = vector => Math.sqrt(dot(vector, vector));
const unit = vector => vector.map(value => value / norm(vector));

export function regularPolygonPoints(n, cx = 160, cy = 150, r = 100) {
  if (!Number.isInteger(n) || n < 3 || n > 360) {
    throw new RangeError('正多角形の頂点数は3以上360以下の整数で指定します。');
  }
  return Array.from({ length: n }, (_, i) => {
    const angle = -Math.PI / 2 + TAU * i / n;
    return `${round(cx + Math.cos(angle) * r)},${round(cy + Math.sin(angle) * r)}`;
  }).join(' ');
}

function makeVertices(kind) {
  const signs = [-1, 1];
  if (kind === 'tetra') return [[1, 1, 1], [1, -1, -1], [-1, 1, -1], [-1, -1, 1]];
  if (kind === 'cube') return signs.flatMap(x => signs.flatMap(y => signs.map(z => [x, y, z])));
  if (kind === 'octa') return [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];
  if (kind === 'icosa') {
    return signs.flatMap(a => signs.flatMap(b => [[0, a, b * PHI], [a, b * PHI, 0], [b * PHI, 0, a]]));
  }
  if (kind === 'dodeca') {
    return [
      ...makeVertices('cube'),
      ...signs.flatMap(a => signs.flatMap(b => [[0, a / PHI, b * PHI], [a / PHI, b * PHI, 0], [a * PHI, 0, b / PHI]]))
    ];
  }
  throw new RangeError(`不明な正多面体です: ${kind}`);
}

function convexFaces(vertices, sides) {
  const found = new Map();
  const tolerance = 1e-7;
  for (let a = 0; a < vertices.length - 2; a++) {
    for (let b = a + 1; b < vertices.length - 1; b++) {
      for (let c = b + 1; c < vertices.length; c++) {
        let normal = cross(sub(vertices[b], vertices[a]), sub(vertices[c], vertices[a]));
        if (norm(normal) < tolerance) continue;
        normal = unit(normal);
        const distances = vertices.map(point => dot(normal, sub(point, vertices[a])));
        if (distances.some(distance => distance > tolerance) && distances.some(distance => distance < -tolerance)) continue;
        const indices = distances.flatMap((distance, index) => Math.abs(distance) < tolerance ? [index] : []);
        if (indices.length !== sides) continue;
        const key = indices.join('-');
        if (found.has(key)) continue;
        const center = indices.reduce((sum, index) => add(sum, vertices[index]), [0, 0, 0]).map(value => value / sides);
        if (dot(normal, center) < 0) normal = normal.map(value => -value);
        const xAxis = unit(sub(vertices[indices[0]], center));
        const yAxis = cross(normal, xAxis);
        indices.sort((i, j) => {
          const p = sub(vertices[i], center), q = sub(vertices[j], center);
          return Math.atan2(dot(p, yAxis), dot(p, xAxis)) - Math.atan2(dot(q, yAxis), dot(q, xAxis));
        });
        found.set(key, { indices, normal });
      }
    }
  }
  return [...found.values()];
}

function model(kind) {
  if (cache.has(kind)) return cache.get(kind);
  const definitions = {
    tetra: { name: '正四面体', faces: 4, faceSides: 3 },
    cube: { name: '立方体', faces: 6, faceSides: 4 },
    octa: { name: '正八面体', faces: 8, faceSides: 3 },
    icosa: { name: '正二十面体', faces: 20, faceSides: 3 },
    dodeca: { name: '正十二面体', faces: 12, faceSides: 5 }
  };
  const definition = definitions[kind];
  if (!definition) throw new RangeError(`不明な正多面体です: ${kind}`);
  const vertices = makeVertices(kind);
  let edgeLengthSquared = Infinity;
  for (let i = 0; i < vertices.length; i++) {
    for (let j = i + 1; j < vertices.length; j++) {
      edgeLengthSquared = Math.min(edgeLengthSquared, dot(sub(vertices[i], vertices[j]), sub(vertices[i], vertices[j])));
    }
  }
  const edges = [];
  for (let i = 0; i < vertices.length; i++) {
    for (let j = i + 1; j < vertices.length; j++) {
      const difference = sub(vertices[i], vertices[j]);
      if (Math.abs(dot(difference, difference) - edgeLengthSquared) < 1e-7) edges.push([i, j]);
    }
  }
  const result = {
    ...definition,
    sum: definition.faces * (definition.faceSides - 2) * 180,
    vertices,
    edges,
    facePolygons: convexFaces(vertices, definition.faceSides)
  };
  if (result.facePolygons.length !== result.faces) throw new Error('正多面体の面の生成に失敗しました。');
  cache.set(kind, result);
  return result;
}

export function getSolid(kind) {
  const { name, faces, faceSides, sum, vertices, edges } = model(kind);
  return { name, faces, faceSides, sum, vertices: vertices.map(point => [...point]), edges: edges.map(edge => [...edge]) };
}

export function solidSVG(kind, angle = 0, width = 360, height = 300) {
  const shape = model(kind);
  const yaw = angle + 0.52;
  const pitch = -0.36;
  const rotate = ([x, y, z]) => {
    const nextX = x * Math.cos(yaw) + z * Math.sin(yaw);
    const nextZ = -x * Math.sin(yaw) + z * Math.cos(yaw);
    return [nextX, y * Math.cos(pitch) - nextZ * Math.sin(pitch), y * Math.sin(pitch) + nextZ * Math.cos(pitch)];
  };
  const radius = Math.max(...shape.vertices.map(norm));
  const scale = Math.min(width, height) * 0.39 / radius;
  const rotated = shape.vertices.map(rotate);
  const projected = rotated.map(([x, y, z]) => [width / 2 + x * scale, height / 2 - y * scale, z]);
  const faces = shape.facePolygons.map(face => ({
    ...face,
    normal: rotate(face.normal),
    depth: face.indices.reduce((sum, index) => sum + rotated[index][2], 0) / face.indices.length
  })).sort((a, b) => a.depth - b.depth);
  const visibleVertices = new Set();
  const visibleEdges = new Set();
  const filledFaces = faces.filter(face => face.normal[2] > 0).map(face => {
    face.indices.forEach((index, i) => {
      visibleVertices.add(index);
      const next = face.indices[(i + 1) % face.indices.length];
      visibleEdges.add([Math.min(index, next), Math.max(index, next)].join('-'));
    });
    const points = face.indices.map(index => projected[index].slice(0, 2).map(round).join(',')).join(' ');
    const opacity = round(0.07 + face.normal[2] * 0.17);
    return `<polygon points="${points}" fill="#2765d6" fill-opacity="${opacity}"/>`;
  }).join('');
  const edgeLines = shape.edges.map(([a, b]) => {
    const visible = visibleEdges.has(`${a}-${b}`);
    return { visible, svg: `<line x1="${round(projected[a][0])}" y1="${round(projected[a][1])}" x2="${round(projected[b][0])}" y2="${round(projected[b][1])}" stroke="#17191c" stroke-width="${visible ? 2.3 : 1.5}" opacity="${visible ? 1 : 0.2}"${visible ? '' : ' stroke-dasharray="4 5"'}/>` };
  }).sort((a, b) => Number(a.visible) - Number(b.visible)).map(edge => edge.svg).join('');
  const dots = [...visibleVertices].map(index => `<circle cx="${round(projected[index][0])}" cy="${round(projected[index][1])}" r="3" fill="#17191c"/>`).join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" role="img" aria-label="${shape.name}" class="solid-geometry"><title>${shape.name}の回転投影図</title><g stroke-linecap="round" stroke-linejoin="round">${filledFaces}${edgeLines}${dots}</g></svg>`;
}

export function flowerSVG(count, width = 360, height = 300) {
  const total = Math.max(1, Math.min(7, Math.round(Number(count) || 1)));
  const radius = Math.min(width, height) * 0.22;
  const centers = [[width / 2, height / 2]];
  for (let i = 0; i < 6; i++) {
    const angle = -Math.PI / 2 + TAU * i / 6;
    centers.push([width / 2 + Math.cos(angle) * radius, height / 2 + Math.sin(angle) * radius]);
  }
  const circles = centers.slice(0, total).map(([cx, cy], i) => `<circle cx="${round(cx)}" cy="${round(cy)}" r="${round(radius)}" fill="${i === total - 1 ? '#ee4d3d' : '#2765d6'}" fill-opacity="0.025" stroke="${i === total - 1 ? '#ee4d3d' : '#17191c'}" stroke-width="2.2"/>`).join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" role="img" aria-label="同じ半径の円が${total}個重なる図" class="flower-geometry"><title>同じ半径の円を${total}個重ねた図</title>${circles}</svg>`;
}
