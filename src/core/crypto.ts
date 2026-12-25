import nacl from 'tweetnacl';
import { concat, fromB64, fromUtf8, toB64, utf8 } from './bytes';

export const newKey = () => toB64(nacl.randomBytes(32));
export const newId = () => toB64(nacl.randomBytes(12));

const derive = (key: string, label: string) => nacl.hash(concat(utf8(label), fromB64(key)));

/** The public mailbox name for a key. Knowing it does not reveal the key. */
export function topicFor(key: string): string {
  return 'tb1/' + toB64(derive(key, 'tapbridge topic v1').slice(0, 18));
}

/** Encrypts and authenticates a JSON value (XSalsa20-Poly1305). */
export function seal(key: string, value: unknown): string {
  const nonce = nacl.randomBytes(nacl.secretbox.nonceLength);
  const k = derive(key, 'tapbridge box v1').slice(0, 32);
  return toB64(concat(nonce, nacl.secretbox(utf8(JSON.stringify(value)), nonce, k)));
}

/** Returns null for anything not written by someone holding the key. */
export function open(key: string, sealed: string): unknown {
  try {
    const raw = fromB64(sealed);
    const n = nacl.secretbox.nonceLength;
    const k = derive(key, 'tapbridge box v1').slice(0, 32);
    const plain = nacl.secretbox.open(raw.slice(n), raw.slice(0, n), k);
    return plain ? JSON.parse(fromUtf8(plain)) : null;
  } catch {
    return null;
  }
}
