type StockRecord = Record<string, unknown>;

export type InventoryAllocation = { warehouseId: string; sets: number; balanceAfter: number };
export type InventoryReservation = { sizeSets: StockRecord[]; stockByWarehouse: Record<string, number>; allocations: InventoryAllocation[]; variantLabel: string };

function stockMap(value: unknown) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {} as Record<string, number>;
  return Object.fromEntries(Object.entries(value as Record<string, unknown>).map(([key, stock]) => [key, Math.max(0, Number(stock) || 0)]));
}

export function reserveProductStock(data: Record<string, unknown>, variantId: string | undefined, variantLabel: string, requestedSets: number, warehouseIds: string[]): InventoryReservation {
  const wanted = Math.max(1, Math.floor(requestedSets));
  const sizeSets = Array.isArray(data.sizeSets) ? data.sizeSets as StockRecord[] : [];
  let selectedIndex = -1;
  let selected = data as StockRecord;
  if (sizeSets.length) {
    selectedIndex = sizeSets.findIndex((variant) => (variantId && variant.id === variantId) || variant.label === variantLabel);
    if (selectedIndex < 0) throw new Error(`${variantLabel} is no longer available. Return to the style and choose an updated size run.`);
    selected = sizeSets[selectedIndex];
    if (selected.active === false) throw new Error(`${variantLabel} is currently unavailable.`);
  }

  const stockByWarehouse = stockMap(selected.stockByWarehouse);
  const candidates = warehouseIds.map((warehouseId) => ({ warehouseId, available: stockByWarehouse[warehouseId] || 0 }))
    .filter((item) => item.available > 0)
    .sort((left, right) => right.available - left.available || left.warehouseId.localeCompare(right.warehouseId));
  const available = candidates.reduce((sum, item) => sum + item.available, 0);
  if (available < wanted) throw new Error(`Only ${available} ${variantLabel} ${available === 1 ? 'set is' : 'sets are'} available. Update the quantity and try again.`);

  let remaining = wanted;
  const allocations: InventoryAllocation[] = [];
  for (const candidate of candidates) {
    if (remaining <= 0) break;
    const sets = Math.min(remaining, candidate.available);
    const balanceAfter = candidate.available - sets;
    stockByWarehouse[candidate.warehouseId] = balanceAfter;
    allocations.push({ warehouseId: candidate.warehouseId, sets, balanceAfter });
    remaining -= sets;
  }

  const updatedSizeSets = sizeSets.map((variant, index) => index === selectedIndex ? { ...variant, stockByWarehouse } : variant);
  return { sizeSets: updatedSizeSets, stockByWarehouse: selectedIndex < 0 ? stockByWarehouse : stockMap(data.stockByWarehouse), allocations, variantLabel: String(selected.label || variantLabel || 'Standard size run') };
}

