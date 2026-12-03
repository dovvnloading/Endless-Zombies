// Clip a transfer against the actual faces used by the voxel renderer. Its UV
// coordinates stay in projector space across tile joints, raised rails and trim.
function clipEdge(vertices, axis, bound, sign) {
  const result = [];
  let previous = vertices.at(-1);
  for (const current of vertices) {
    const a = (previous[axis] - bound) * sign, b = (current[axis] - bound) * sign;
    if ((a < 0) !== (b < 0)) {
      const fraction = a / (a - b);
      result.push([previous[0] + fraction * (current[0] - previous[0]),
        previous[1] + fraction * (current[1] - previous[1])]);
    }
    if (b >= 0) result.push(current);
    previous = current;
  }
  return result;
}

export function indexBloodReceivers(boxes) {
  const cells = new Map(), cell = coordinate => Math.floor(coordinate / 4);
  for (const [index, box] of boxes.entries()) {
    for (let ix = cell(box.x-box.sx/2); ix <= cell(box.x+box.sx/2); ix++)
      for (let iz = cell(box.z-box.sz/2); iz <= cell(box.z+box.sz/2); iz++) {
        const key = ix + ',' + iz;
        if (!cells.has(key)) cells.set(key, []);
        cells.get(key).push(index);
      }
  }
  return (nx, ny, nz, s, t, d, extentS, extentT) => {
    const x = ny ? s : nz ? nz*s : nx*d;
    const z = ny ? -t : nz ? nz*d : -nx*s;
    const rx = nx ? .19 : extentS;
    const rz = ny ? extentT : nz ? .19 : extentS;
    const candidates = new Set();
    for (let ix = cell(x-rx); ix <= cell(x+rx); ix++)
      for (let iz = cell(z-rz); iz <= cell(z+rz); iz++)
        for (const index of cells.get(ix + ',' + iz) || []) candidates.add(index);
    // Preserve authored receiver order for overlapping, transparent triangles.
    return [...candidates].sort((a, b) => a - b).map(index => boxes[index]);
  };
}

export function projectBlood(boxes, output, type, x, y, z, width, height, normal, roll, mirror) {
  const [nx, ny, nz] = normal;
  // s and t point right and up along the receiver. d points towards its viewer.
  const s = ny ? x : nz ? nz*x : -nx*z;
  const t = ny ? -z : y;
  const d = nx*x + ny*y + nz*z;
  const cos = Math.cos(roll), sin = Math.sin(roll);
  const extentS = (Math.abs(cos)*width + Math.abs(sin)*height)/2;
  const extentT = (Math.abs(sin)*width + Math.abs(cos)*height)/2;
  const corners = [[-1,-1],[1,-1],[1,1],[-1,1]].map(([u,v]) =>
    [s + (u*width*cos-v*height*sin)/2, t + (u*width*sin+v*height*cos)/2]);
  const emit = ([px,py], depth) => {
    if (ny) output.positions.push(px,depth,-py);
    else if (nz) output.positions.push(nz*px,py,nz*depth);
    else output.positions.push(nx*depth,py,-nx*px);
    output.normals.push(nx,ny,nz);
    const u = .5 + ((px-s)*cos+(py-t)*sin)/width;
    const v = .5 + (-(px-s)*sin+(py-t)*cos)/height;
    output.uvs.push((type%4 + (mirror ? 1-u : u))/4,(2-Math.floor(type/4)+v)/3);
  };
  const candidates = typeof boxes === 'function' ? boxes(nx, ny, nz, s, t, d, extentS, extentT) : boxes;
  for (const box of candidates) {
    const depth = nx*box.x + ny*box.y + nz*box.z + (ny ? box.sy : nx ? box.sx : box.sz)/2;
    if (depth < d-.19 || depth > d+.17) continue;
    const centerS = ny ? box.x : nz ? nz*box.x : -nx*box.z;
    const centerT = ny ? -box.z : box.y;
    const halfS = (nx ? box.sz : box.sx)/2, halfT = (ny ? box.sz : box.sy)/2;
    if (Math.abs(centerS-s) >= halfS+extentS || Math.abs(centerT-t) >= halfT+extentT) continue;
    let polygon = clipEdge(corners,0,centerS-halfS,1);
    polygon = clipEdge(polygon,0,centerS+halfS,-1);
    polygon = clipEdge(polygon,1,centerT-halfT,1);
    polygon = clipEdge(polygon,1,centerT+halfT,-1);
    for (let i=1;i+1<polygon.length;i++) {
      emit(polygon[0],depth+.0012); emit(polygon[i],depth+.0012); emit(polygon[i+1],depth+.0012);
    }
  }
}
