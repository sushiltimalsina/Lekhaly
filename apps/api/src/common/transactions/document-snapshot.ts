type Identity = { name: string; address: string | null; panNumber: string | null; vatNumber: string | null };
type CatalogItem = { name: string; unit: string | null; baseUnit: string | null; hsCode: string | null; productType?: string | null; size?: string | null; model?: string | null; brand?: string | null; origin?: string };

export function identitySnapshot({ name, address, panNumber, vatNumber }: Identity) {
  return { name, address, panNumber, vatNumber };
}

export function itemSnapshot({ name, unit, baseUnit, hsCode, productType, size, model, brand, origin }: CatalogItem) {
  return { name, unit: unit ?? baseUnit, hsCode, productType, size, model, brand, origin: origin ?? "unknown" };
}
