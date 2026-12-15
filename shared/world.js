import { isSolid } from './blocks.js';
export class World {
  constructor(sx, sy, sz) {
    this.sx = sx; this.sy = sy; this.sz = sz;
    this.data = new Uint8Array(sx * sy * sz);
  }
  inb(x, y, z) { return x >= 0 && y >= 0 && z >= 0 && x < this.sx && y < this.sy && z < this.sz; }
  idx(x, y, z) { return (y * this.sz + z) * this.sx + x; }
  get(x, y, z) { x |= 0; y |= 0; z |= 0; return this.inb(x, y, z) ? this.data[this.idx(x, y, z)] : 0; }
  set(x, y, z, id) { x |= 0; y |= 0; z |= 0; if (this.inb(x, y, z)) this.data[this.idx(x, y, z)] = id; }
  solid(x, y, z) { return isSolid(this.get(Math.floor(x), Math.floor(y), Math.floor(z))); }
  box(x0, y0, z0, x1, y1, z1, id) {
    for (let y = y0; y <= y1; y++) for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) this.set(x, y, z, id);
  }
  // highest solid y at column or -1
  height(x, z) { for (let y = this.sy - 1; y >= 0; y--) if (this.get(x, y, z)) return y; return -1; }
}
