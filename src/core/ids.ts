const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/

let lastTimestamp = 0
let sequence = 0

function toHex(byte: number): string {
  return byte.toString(16).padStart(2, '0')
}

/**
 * Generates an RFC 9562 UUIDv7 identifier (48-bit Unix ms timestamp + monotonic counter + random).
 * Monotonic counter ensures IDs generated in the same millisecond remain sortable by creation order.
 */
export function createId(): string {
  let now = Date.now()
  if (now <= lastTimestamp) {
    sequence += 1
    if (sequence > 0x0fff) {
      now = lastTimestamp + 1
      sequence = 0
    } else {
      now = lastTimestamp
    }
  } else {
    sequence = 0
  }
  lastTimestamp = now

  const bytes = new Uint8Array(16)
  crypto.getRandomValues(bytes)

  // 48-bit big-endian timestamp in bytes 0..5
  bytes[0] = Math.floor(now / 0x10000000000) & 0xff
  bytes[1] = Math.floor(now / 0x100000000) & 0xff
  bytes[2] = Math.floor(now / 0x1000000) & 0xff
  bytes[3] = Math.floor(now / 0x10000) & 0xff
  bytes[4] = Math.floor(now / 0x100) & 0xff
  bytes[5] = now & 0xff

  // Version 7 (0111) + 12-bit monotonic sequence in bytes 6..7
  bytes[6] = 0x70 | ((sequence >> 8) & 0x0f)
  bytes[7] = sequence & 0xff

  // Variant 10xx in byte 8
  bytes[8] = ((bytes[8] ?? 0) & 0x3f) | 0x80

  const hex = Array.from(bytes, toHex).join('')
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`
}

export function isValidUuidV7(value: string): boolean {
  return UUID_REGEX.test(value)
}

