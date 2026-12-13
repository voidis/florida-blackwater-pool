// Prints the embedded texture sizes and material names of a GLB.
// Usage: bun scripts/glb-info.mjs public/models/largemouth-bass.glb
import fs from 'node:fs';

const file = process.argv[2];
const buf = fs.readFileSync(file);
if (buf.readUInt32LE(0) !== 0x46546c67) throw new Error('not a glb');
let off = 12;
let json = null;
let bin = null;
while (off < buf.length) {
  const len = buf.readUInt32LE(off);
  const type = buf.readUInt32LE(off + 4);
  const data = buf.subarray(off + 8, off + 8 + len);
  if (type === 0x4e4f534a) json = JSON.parse(data.toString('utf8'));
  if (type === 0x004e4942) bin = data;
  off += 8 + len + ((4 - (len % 4)) % 4);
}

function pngSize(bytes) {
  if (bytes.readUInt32BE(0) !== 0x89504e47) return null;
  return { w: bytes.readUInt32BE(16), h: bytes.readUInt32BE(20) };
}

const images = (json.images || []).map((img, i) => {
  const bv = json.bufferViews[img.bufferView];
  const bytes = bin.subarray(bv.byteOffset || 0, (bv.byteOffset || 0) + bv.byteLength);
  const size = pngSize(bytes);
  return {
    i,
    name: img.name || '',
    mime: img.mimeType,
    kb: Math.round(bytes.length / 1024),
    size: size ? `${size.w}x${size.h}` : 'jpeg?',
  };
});
console.log(file);
console.log('textures:', JSON.stringify(images));
console.log('materials:', (json.materials || []).map((m) => m.name).join(', '));
console.log('meshes:', (json.meshes || []).map((m) => m.name || '(unnamed)').join(', '));
