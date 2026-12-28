// Dev/test-only in-memory ports. No network, persistence, real addresses, phone numbers or credentials.
import { randomUUID } from 'node:crypto'

export class SyntheticNotificationProvider {
  private sent = 0

  async send(recipientFixture: string): Promise<{ fakeReceiptId: string }> {
    if (!/^fixture-[a-z0-9-]{1,60}$/.test(recipientFixture)) throw new Error('Synthetic fixture required')
    this.sent += 1
    return { fakeReceiptId: randomUUID() }
  }

  count(): number { return this.sent }
}

export class InMemoryPrivateAssetStore {
  private readonly items = new Map<string, Uint8Array>()
  constructor(private readonly maxBytes = 1024 * 1024, private readonly maxItems = 8) {}
  // Internal port only, NOT an authorized download API.
  put(bytes: Uint8Array): string {
    if (bytes.byteLength === 0 || bytes.byteLength > this.maxBytes || this.items.size >= this.maxItems) {
      throw new Error('Synthetic asset limit exceeded')
    }
    const key = randomUUID()
    this.items.set(key, Uint8Array.from(bytes))
    return key
  }
  get(key: string): Uint8Array | undefined {
    const value = this.items.get(key)
    return value && Uint8Array.from(value)
  }
  delete(key: string): void { this.items.delete(key) }
  clear(): void { this.items.clear() }
}
