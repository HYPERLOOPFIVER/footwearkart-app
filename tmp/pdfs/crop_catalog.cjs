const fs = require('fs');
const zlib = require('zlib');

const pdf = fs.readFileSync('catalouge and image of product/walkaroo.pdf');
const source = pdf.toString('latin1');
const objects = new Map();
for (const match of source.matchAll(/(\d+)\s+(\d+)\s+obj([\s\S]*?)endobj/g)) objects.set(+match[1], match[3]);

function decodeAscii85(buffer) {
  const text = buffer.toString('latin1').replace(/\s/g, '').replace(/~>[\s\S]*$/, '');
  const bytes = [];
  for (let i = 0; i < text.length;) {
    if (text[i] === 'z') { bytes.push(0, 0, 0, 0); i++; continue; }
    const count = Math.min(5, text.length - i);
    if (count === 1) break;
    let value = 0;
    for (let j = 0; j < 5; j++) value = value * 85 + (j < count ? text.charCodeAt(i + j) - 33 : 84);
    value >>>= 0;
    const word = [(value >>> 24) & 255, (value >>> 16) & 255, (value >>> 8) & 255, value & 255];
    bytes.push(...word.slice(0, count - 1));
    i += count;
  }
  return Buffer.from(bytes);
}

function content(number) {
  const object = objects.get(number);
  let start = object.indexOf('stream') + 6;
  if (object[start] === '\r') start++;
  if (object[start] === '\n') start++;
  const end = object.lastIndexOf('endstream');
  let bytes = Buffer.from(object.slice(start, end).replace(/[\r\n]+$/, ''), 'latin1');
  if (/ASCII85Decode/.test(object)) bytes = decodeAscii85(bytes);
  if (/FlateDecode/.test(object)) bytes = zlib.inflateSync(bytes);
  return bytes.toString('latin1');
}

function csv(text) {
  const rows = [], row = [];
  let value = '', quoted = false;
  for (let i = 0; i < text.length; i++) {
    const char = text[i];
    if (quoted) {
      if (char === '"' && text[i + 1] === '"') { value += '"'; i++; }
      else if (char === '"') quoted = false;
      else value += char;
    } else if (char === '"') quoted = true;
    else if (char === ',') { row.push(value); value = ''; }
    else if (char === '\n') { row.push(value); rows.push(row.splice(0)); value = ''; }
    else if (char !== '\r') value += char;
  }
  if (value || row.length) { row.push(value); rows.push(row); }
  const [rawHeader, ...body] = rows;
  const header = rawHeader.map((key, index) => index === 0 ? key.replace(/^\uFEFF/, '') : key);
  return body.filter(r => r.length > 1).map(r => Object.fromEntries(header.map((key, i) => [key, r[i] || ''])));
}

const inputFiles = ['tmp/pdfs/first_invoice_products.csv', 'tmp/pdfs/remaining_invoice_import.csv'];
const products = inputFiles.flatMap(path => csv(fs.readFileSync(path, 'utf8')));
const targets = new Map();
for (const product of products) {
  const parts = String(product.sku || '').split('-');
  const article = String(product.articleNumber || parts[0] || '').toUpperCase();
  const color = String(parts[1] || '').toUpperCase();
  if (!article || !color || !product.id) continue;
  const key = `${article}|${color}`;
  if (!targets.has(key)) targets.set(key, { article, color, productIds: [] });
  targets.get(key).productIds.push(product.id);
}

const occurrences = new Map();
let page = 0;
for (const [pageObject, body] of objects) {
  if (!/\/Type\s*\/Page\b/.test(body)) continue;
  page++;
  const ref = body.match(/\/Contents\s+(\d+)\s+\d+\s+R/);
  if (!ref) continue;
  const text = content(+ref[1]);
  const matrices = [...text.matchAll(/q\s*1 0 0 1\s+([\d.-]+)\s+([\d.-]+)\s+cm/g)];
  const outer = matrices.find(m => +m[1] !== 0 || +m[2] !== 0);
  const rows = new Map();
  for (const label of text.matchAll(/\(([^()]*)\) Tj/g)) {
    const index = label.index;
    const transform = [...text.slice(0, index).matchAll(/q\s*1 0 0 1\s+([\d.-]+)\s+([\d.-]+)\s+cm/g)].pop();
    if (!transform) continue;
    const x = +transform[1], y = +transform[2];
    const key = y.toFixed(2);
    if (!rows.has(key)) rows.set(key, { y, cells: {} });
    rows.get(key).cells[x.toFixed(1)] = label[1];
  }
  const images = [];
  for (const match of text.matchAll(/\/(FormXob\.[A-Za-z0-9]+)\s+Do/g)) {
    const index = match.index;
    const prefix = text.slice(0, index);
    const firstMatrix = [...prefix.matchAll(/q\s*1 0 0 1\s+([\d.-]+)\s+([\d.-]+)\s+cm/g)].pop();
    if (!firstMatrix) continue;
    const transformStart = firstMatrix.index;
    const placement = text.slice(transformStart, index).match(/q\s*1 0 0 1\s+([\d.-]+)\s+([\d.-]+)\s+cm\s*q\s*([\d.-]+) 0 0 ([\d.-]+) 0 0 cm/);
    if (!placement) continue;
    images.push({ x: +placement[1], y: +placement[2], w: +placement[3], h: +placement[4], form: match[1] });
  }
  for (const row of rows.values()) {
    const article = row.cells['3.0'];
    const color = row.cells['64.2'];
    if (!article || !color) continue;
    const key = `${article.toUpperCase()}|${color.toUpperCase()}`;
    if (!targets.has(key)) continue;
    const matchingImages = images.filter(image => image.x >= 580);
    if (!occurrences.has(key)) occurrences.set(key, []);
    for (const image of matchingImages) {
      const center = image.y + image.h / 2;
      const distance = Math.abs(center - row.y);
      if (distance <= 60 && outer) occurrences.get(key).push({ page, pageObject, outerX: +outer[1], outerY: +outer[2], rowY: row.y, distance, image });
    }
  }
}

const manifest = [];
for (const [key, target] of targets) {
  const candidates = (occurrences.get(key) || []).sort((a, b) => a.distance - b.distance);
  const chosen = candidates[0];
  if (!chosen) { manifest.push({ ...target, key, missing: true }); continue; }
  manifest.push({ ...target, key, page: chosen.page, outerX: chosen.outerX, outerY: chosen.outerY, rowY: chosen.rowY, delta: chosen.distance, image: chosen.image, matchCount: candidates.length });
}
fs.writeFileSync('tmp/pdfs/catalog_image_manifest.json', JSON.stringify(manifest, null, 2));
console.log(JSON.stringify({ products: products.length, uniqueArticleColors: targets.size, matched: manifest.filter(x => !x.missing).length, missing: manifest.filter(x => x.missing).map(x => x.key), sample: manifest.filter(x => !x.missing).slice(0, 4) }, null, 2));
