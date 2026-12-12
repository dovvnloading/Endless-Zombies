// One probe per quarter metre. Each tile is an XZ section, increasing in Y.
// Keep the atlas below the WebGL 2 minimum maximum texture dimension.
export const probes=Object.freeze({
  x:-20, y:-.5, z:-105, scale:4, width:304, height:40, depth:512, columns:8,
  ceiling:.48,
});

export function tileOrigin(slice){
  return [(slice%probes.columns)*probes.width,Math.floor(slice/probes.columns)*probes.depth];
}
