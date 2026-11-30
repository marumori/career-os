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
