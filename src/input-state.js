// Unlocked mouse input has two meanings. Commit the entire gesture to looking
// once it travels past click slop, even if the cursor returns to its origin.
export class DragLook {
  begin(id, x, y) {
    this.id = id;
    this.origin = this.last = { x, y };
    this.moved = false;
  }
  move(id, x, y) {
    if (this.id !== id) return null;
    if (!this.moved && Math.hypot(x - this.origin.x, y - this.origin.y) < 4) return null;
    this.moved = true;
    const delta = { x: x - this.last.x, y: y - this.last.y };
    this.last = { x, y };
    return delta;
  }
  finish(id, x, y) {
    if (this.id !== id) return false;
    const click = !this.moved && Math.hypot(x - this.origin.x, y - this.origin.y) < 4;
    this.cancel();
    return click;
  }
  cancel() { this.id = null; }
}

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
