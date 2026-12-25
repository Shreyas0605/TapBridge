import { newId, open, seal, topicFor } from './crypto';
import { Relay } from './relay';

export type Side = 'home' | 'helper';
export interface Note {
  k: string;
  [field: string]: any;
}

const MAX_AGE_MS = 10 * 60_000;

/** An encrypted two-way channel between the two phones that share a key. */
export class Channel {
  private seen = new Map<string, number>();
  private off: () => void;
  private topic: string;

  constructor(
    private relay: Relay,
    private key: string,
    private side: Side,
    private onNote: (n: Note) => void
  ) {
    this.topic = topicFor(key);
    this.off = relay.listen(this.topic, (t) => this.receive(t));
  }

  send(note: Note) {
    this.relay.publish(
      this.topic,
      seal(this.key, { id: newId(), from: this.side, t: this.relay.now(), n: note })
    );
  }

  close() {
    this.off();
  }

  private receive(text: string) {
    const m = open(this.key, text) as { id?: string; from?: string; t?: number; n?: Note } | null;
    if (!m || typeof m.id !== 'string' || typeof m.t !== 'number' || typeof m.n?.k !== 'string') return;
    if (m.from === this.side) return;
    const now = this.relay.now();
    if (Math.abs(now - m.t) > MAX_AGE_MS || this.seen.has(m.id)) return;
    this.seen.set(m.id, now);
    if (this.seen.size > 500) {
      for (const [id, at] of this.seen) if (now - at > MAX_AGE_MS * 2) this.seen.delete(id);
    }
    this.onNote(m.n);
  }
}
