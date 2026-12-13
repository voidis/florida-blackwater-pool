import { readFileSync } from 'node:fs';

for (const path of process.argv.slice(2)) {
  const buf = readFileSync(path);
  const dv = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  const jsonLen = dv.getUint32(12, true);
  const json = JSON.parse(new TextDecoder().decode(new Uint8Array(buf.buffer, buf.byteOffset + 20, jsonLen)));
  const posAccessors = (json.accessors || []).filter((a) => a.type === 'VEC3' && a.min && a.max);
  console.log('===', path);
  console.log('nodes:', (json.nodes || []).map((n) => n.name).join(', '));
  console.log('meshes:', (json.meshes || []).map((m) => m.name).join(', '));
  console.log('materials:', (json.materials || []).map((m) => m.name).join(', '));
  console.log('animations:', (json.animations || []).map((a) => `${a.name}(${a.channels.length}ch)`).join(', '));
  console.log('bounds:', posAccessors.slice(0, 2).map((a) => `${a.min.map((v) => v.toFixed(3))}..${a.max.map((v) => v.toFixed(3))}`).join(' | '));
  console.log('images:', (json.images || []).map((i) => i.mimeType || i.uri).join(', '));
}
