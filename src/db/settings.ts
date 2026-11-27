import { db } from './database.ts'

export interface ShopSettings {
  shopName: string
  /** SYP piasters per 1 USD (e.g. 15200 = 152 New SYP). */
  sypPiastersPerUsd: number
  /** Rounding step in piasters for converted or bulk-adjusted prices (e.g. 100 = 1 SYP). */
  roundingStepPiasters: number
}

export const DEFAULT_SHOP_SETTINGS: ShopSettings = {
  shopName: 'بوتيك',
  sypPiastersPerUsd: 15200,
  roundingStepPiasters: 100,
}

export async function getShopSettings(): Promise<ShopSettings> {
  const rows = await db.appMeta
    .where('key')
    .anyOf(['shopName', 'sypPiastersPerUsd', 'roundingStepPiasters'])
    .toArray()

  const map = new Map(rows.map((r) => [r.key, r.value]))
  return {
    shopName:
      typeof map.get('shopName') === 'string' && String(map.get('shopName')).trim()
        ? String(map.get('shopName'))
        : DEFAULT_SHOP_SETTINGS.shopName,
    sypPiastersPerUsd:
      typeof map.get('sypPiastersPerUsd') === 'number' && Number(map.get('sypPiastersPerUsd')) > 0
        ? Number(map.get('sypPiastersPerUsd'))
        : DEFAULT_SHOP_SETTINGS.sypPiastersPerUsd,
    roundingStepPiasters:
      typeof map.get('roundingStepPiasters') === 'number' &&
      Number(map.get('roundingStepPiasters')) > 0
        ? Number(map.get('roundingStepPiasters'))
        : DEFAULT_SHOP_SETTINGS.roundingStepPiasters,
  }
}

export async function saveShopSettings(patch: Partial<ShopSettings>): Promise<void> {
  const now = Date.now()
  const records = Object.entries(patch)
    .filter((entry): entry is [string, string | number] => entry[1] !== undefined)
    .map(([key, value]) => ({ key, value, updatedAt: now }))

  if (records.length > 0) {
    await db.appMeta.bulkPut(records)
  }
}

