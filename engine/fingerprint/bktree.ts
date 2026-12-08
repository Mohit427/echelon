import { hamming64 } from "./hamming";

interface Node<T> {
  hash: bigint;
  items: T[];
  children: Map<number, Node<T>>;
}

/** BK-tree over 64-bit hashes with Hamming distance. Exact radius search. */
export class BKTree<T> {
  private root: Node<T> | null = null;
  private count = 0;

  get size() {
    return this.count;
  }

  add(hash: bigint, item: T): void {
    this.count++;
    if (!this.root) {
      this.root = { hash, items: [item], children: new Map() };
      return;
    }
    let node = this.root;
    for (;;) {
      const d = hamming64(hash, node.hash);
      if (d === 0) {
        node.items.push(item);
        return;
      }
      const next = node.children.get(d);
      if (!next) {
        node.children.set(d, { hash, items: [item], children: new Map() });
        return;
      }
      node = next;
    }
  }

  /** All items within `radius`, sorted nearest first. */
  search(hash: bigint, radius: number): { item: T; distance: number }[] {
    const out: { item: T; distance: number }[] = [];
    if (!this.root) return out;
    const stack: Node<T>[] = [this.root];
    while (stack.length) {
      const node = stack.pop()!;
      const d = hamming64(hash, node.hash);
      if (d <= radius) for (const item of node.items) out.push({ item, distance: d });
      for (const [edge, child] of node.children)
        if (edge >= d - radius && edge <= d + radius) stack.push(child);
    }
    return out.sort((a, b) => a.distance - b.distance);
  }

  nearest(hash: bigint, maxRadius = 64): { item: T; distance: number } | null {
    for (let r = 0; r <= maxRadius; r = r === 0 ? 4 : r * 2) {
      const hits = this.search(hash, Math.min(r, maxRadius));
      if (hits.length) return hits[0];
      if (r >= maxRadius) break;
    }
    return null;
  }
}
