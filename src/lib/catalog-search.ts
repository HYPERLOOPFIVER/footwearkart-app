import type { Product } from '@/lib/catalog';

type SearchField = { value: string; words: string[]; weight: number };
const productFieldCache = new WeakMap<Product, SearchField[]>();
const tokenCache = new Map<string, { query: string; tokens: string[] }>();

function normalize(value: string) {
  return value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
}

function closeEnough(left: string, right: string) {
  if (left === right || left.startsWith(right) || right.startsWith(left)) return true;
  if (Math.abs(left.length - right.length) > 1 || Math.min(left.length, right.length) < 5) return false;
  let row = Array.from({ length: right.length + 1 }, (_, index) => index);
  for (let i = 1; i <= left.length; i += 1) {
    const next = [i];
    for (let j = 1; j <= right.length; j += 1) {
      next[j] = Math.min(next[j - 1] + 1, row[j] + 1, row[j - 1] + (left[i - 1] === right[j - 1] ? 0 : 1));
    }
    row = next;
  }
  return row[right.length] <= 1;
}

function searchFields(product: Product) {
  const cached = productFieldCache.get(product);
  if (cached) return cached;
  const fields = [
    { value: product.name, weight: 120 },
    { value: product.articleNumber || '', weight: 115 },
    { value: product.brand, weight: 110 },
    { value: product.category, weight: 90 },
    { value: product.subcategory || '', weight: 85 },
    { value: product.type || '', weight: 80 },
    { value: product.material || '', weight: 55 },
    { value: product.tags.join(' '), weight: 50 },
    { value: product.promoTags.join(' '), weight: 45 },
    { value: product.sizes.join(' '), weight: 40 },
    { value: product.description || '', weight: 20 },
  ].map(({ value, weight }) => {
    const normalized = normalize(value);
    return { value: normalized, words: normalized.split(' ').filter(Boolean), weight };
  });
  productFieldCache.set(product, fields);
  return fields;
}

function searchTokens(search: string) {
  const cached = tokenCache.get(search);
  if (cached) return cached;
  const query = normalize(search);
  const value = { query, tokens: query.split(' ').filter(Boolean) };
  tokenCache.set(search, value);
  if (tokenCache.size > 32) tokenCache.delete(tokenCache.keys().next().value!);
  return value;
}

export function catalogSearchScore(product: Product, search: string) {
  const { query, tokens } = searchTokens(search);
  if (!query) return 0;
  const fields = searchFields(product);
  let score = 0;
  const fullPhraseMatches = fields.filter((field) => field.value.includes(query));
  if (fullPhraseMatches.length) score += Math.max(...fullPhraseMatches.map((field) => field.weight)) + 45;
  let matchedTokens = 0;
  for (const token of tokens) {
    let best = 0;
    for (const field of fields) {
      if (field.words.some((word) => word === token)) best = Math.max(best, field.weight + 30);
      else if (field.words.some((word) => word.includes(token) || closeEnough(word, token))) best = Math.max(best, field.weight);
    }
    if (best) matchedTokens += 1;
    score += best;
  }
  if (tokens.length > 1 && matchedTokens === tokens.length) score += 80;
  return score;
}

export function catalogSearchQueryTokens(search: string) {
  return [...new Set(normalize(search).split(' ').filter((token) => token.length >= 2))].slice(0, 3);
}

export function productSearchIndexTokens(product: Product) {
  const fields = [product.name, product.articleNumber || '', product.brand, product.category, product.subcategory || '', product.type || '', product.material || '', ...product.tags, ...product.promoTags, ...product.sizes, product.description || ''];
  const tokens = new Set<string>();
  for (const word of normalize(fields.join(' ')).split(' ').filter((token) => token.length >= 2)) {
    tokens.add(word);
    for (let length = 2; length <= Math.min(word.length, 10); length += 1) tokens.add(word.slice(0, length));
  }
  return [...tokens].slice(0, 240);
}

export function searchCatalog(products: Product[], search: string, limit?: number) {
  if (!searchTokens(search).query) return [];
  const results = products
    .map((product) => ({ product, score: catalogSearchScore(product, search) }))
    .filter((result) => result.score > 0)
    .sort((left, right) => right.score - left.score || left.product.name.localeCompare(right.product.name));
  return typeof limit === 'number' ? results.slice(0, limit) : results;
}

