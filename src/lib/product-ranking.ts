import { isProductVisible, productIsSoldOut, type Product } from '@/lib/catalog';

/**
 * Ranks products only from catalogue demand signals. A lower sales rank is
 * better; explicit fast-moving flags break ties before unit volume.
 */
export function rankTrendingProducts(products: Product[]) {
  return products
    .filter((product) => isProductVisible(product)
      && !productIsSoldOut(product)
      && (Boolean(product.demandRank) || product.fastMoving || product.unitsSold > 0))
    .sort((left, right) => {
      const leftRank = left.demandRank ?? Number.MAX_SAFE_INTEGER;
      const rightRank = right.demandRank ?? Number.MAX_SAFE_INTEGER;
      if (leftRank !== rightRank) return leftRank - rightRank;
      if (left.fastMoving !== right.fastMoving) return Number(right.fastMoving) - Number(left.fastMoving);
      if (left.unitsSold !== right.unitsSold) return right.unitsSold - left.unitsSold;
      return (right.createdAt ?? 0) - (left.createdAt ?? 0);
    });
}

export function productDemandSignal(product: Product) {
  const signals = [
    product.demandRank ? `Rank #${product.demandRank}` : '',
    product.fastMoving ? 'Fast-moving' : '',
    product.unitsSold > 0 ? `${product.unitsSold.toLocaleString('en-IN')} sold` : '',
  ].filter(Boolean);
  return signals.join(' · ');
}
