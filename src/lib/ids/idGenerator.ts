import { EntityPrefix } from '../../types';

/**
 * Record IDs must be unique across every device a person uses, because the
 * laptop and the phone both write into the same Google Sheet. A per-device
 * counter (APP-000001 on both) let one sync silently overwrite the other's
 * record, so IDs are now random: PREFIX-XXXXXXXX (8 Crockford base-32
 * characters, about 1.1 trillion values per prefix).
 *
 * Old counter IDs (APP-000001) stay valid; mergeFromRemote re-keys a local
 * record if another device used the same old ID for a different record.
 */

const ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ'; // Crockford: no I, L, O, U

function randomChars(n: number): string {
  const bytes = new Uint8Array(n);
  const c = (globalThis as { crypto?: Crypto }).crypto;
  if (c?.getRandomValues) c.getRandomValues(bytes);
  else for (let i = 0; i < n; i++) bytes[i] = Math.floor(Math.random() * 256);
  let out = '';
  for (let i = 0; i < n; i++) out += ALPHABET[bytes[i] % 32];
  return out;
}

export function generateRecordId(prefix: EntityPrefix): string {
  return `${prefix}-${randomChars(8)}`;
}

/** True for the old per-device counter format (APP-000001), which can clash across devices. */
export function isLegacyCounterId(id: string): boolean {
  return /^[A-Z]+-\d{6}$/.test(id);
}

export function generateCorrelationId(): string {
  return `COR-${Date.now().toString(36).toUpperCase()}-${randomChars(6)}`;
}

/**
 * A repeatable ID for a row someone typed into the sheet without an ID, so
 * reading the same row twice (for example after a retried sync) gives the
 * same record instead of a duplicate.
 */
export function stableRecordId(prefix: EntityPrefix, parts: string[]): string {
  const text = parts.map((p) => p.trim().toLowerCase()).join('␟');
  let h1 = 0x811c9dc5;
  let h2 = 0x01000193;
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 0x01000193);
    h2 = Math.imul(h2 ^ c, 0x5bd1e995) ^ (h2 >>> 13);
  }
  let n = BigInt(h1 >>> 0) * 4294967296n + BigInt(h2 >>> 0);
  let out = '';
  for (let i = 0; i < 8; i++) {
    out = ALPHABET[Number(n % 32n)] + out;
    n /= 32n;
  }
  return `${prefix}-${out}`;
}
