// A pointer belongs to a single control until released. Multiple fingers may
// independently move, look and fire; an unrelated cancellation cannot stop them.
export class PointerOwners {
  constructor() { this.owners = new Map(); }
  claim(control, id) {
    if (this.owners.has(control) || [...this.owners.values()].includes(id)) return false;
    this.owners.set(control, id); return true;
  }
  capture(control, id, target) {
    if (!this.claim(control, id)) return false;
    try { target.setPointerCapture(id); return true; }
    catch { this.release(control, id); return false; }
  }
  held(control) { return this.owners.has(control); }
  owns(control, id) { return this.owners.get(control) === id && this.owners.has(control); }
  release(control, id) {
    if (!this.owns(control, id)) return false;
    this.owners.delete(control); return true;
  }
  reset() { const held = [...this.owners]; this.owners.clear(); return held; }
}
