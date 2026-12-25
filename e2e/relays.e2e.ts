/** Checks that the free public servers really pass notes between two devices. */
import { expect, it } from 'vitest';
import WebSocket from 'ws';
import { newKey, seal, topicFor } from '../src/core/crypto';
import { PUBLIC_RELAYS, Relay } from '../src/core/relay';

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

it('at least two of the public servers carry a full-size note', async () => {
  let good = 0;
  for (const url of PUBLIC_RELAYS) {
    const make = () => new Relay((u) => new WebSocket(u, 'mqtt') as any, [url]);
    const [a, b] = [make(), make()];
    const key = newKey();
    const note = seal(key, { sdp: 'x'.repeat(6000) });
    let got = '';
    a.listen(topicFor(key), (t) => (got = t));
    a.start();
    b.start();
    const t0 = Date.now();
    while (!(a.online && b.online) && Date.now() - t0 < 12_000) await sleep(50);
    const joined = Date.now() - t0;
    await sleep(500);
    const t1 = Date.now();
    b.publish(topicFor(key), note);
    while (!got && Date.now() - t1 < 6_000) await sleep(10);
    const ok = got === note;
    console.log(url, ok ? `works: joined in ${joined} ms, delivered in ${Date.now() - t1} ms` : `FAILED (online ${a.online}/${b.online})`);
    if (ok) good++;
    a.stop();
    b.stop();
  }
  expect(good).toBeGreaterThanOrEqual(2);
});
