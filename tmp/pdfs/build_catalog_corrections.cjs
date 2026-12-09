const fs = require('node:fs');

function parseCsv(text) {
  const rows = [];
  let row = [], value = '', quoted = false;
  for (let i = 0; i < text.length; i++) {
    const char = text[i];
    if (char === '"' && text[i + 1] === '"' && quoted) { value += '"'; i++; }
    else if (char === '"') quoted = !quoted;
    else if (char === ',' && !quoted) { row.push(value); value = ''; }
    else if ((char === '\r' || char === '\n') && !quoted) {
      if (char === '\r' && text[i + 1] === '\n') i++;
      row.push(value); if (row.some(cell => cell.trim())) rows.push(row);
      row = []; value = '';
    } else value += char;
  }
  row.push(value); if (row.some(cell => cell.trim())) rows.push(row);
  const headers = (rows.shift() || []).map((header, index) => index === 0 ? header.replace(/^\uFEFF/, '') : header);
  return rows.map(cells => Object.fromEntries(headers.map((header, index) => [header, (cells[index] || '').trim()])));
}

function toCsv(rows, columns) {
  return [columns, ...rows.map(row => columns.map(column => row[column] ?? ''))]
    .map(row => row.map(value => `"${String(value).replaceAll('"', '""')}"`).join(','))
    .join('\r\n');
}

const sourceRows = [
  ...parseCsv(fs.readFileSync('tmp/pdfs/first_invoice_products.csv', 'utf8')),
  ...parseCsv(fs.readFileSync('tmp/pdfs/remaining_invoice_import.csv', 'utf8')),
];
const catalogue = JSON.parse(fs.readFileSync('tmp/pdfs/catalogue_article_rows.json', 'utf8'));
const payload = JSON.parse(fs.readFileSync('tmp/pdfs/compact_asset_payload.json', 'utf8'));
const exactImages = payload.productImages || {};
const colors = {
  BLK: 'Black', BRN: 'Brown', BKBK: 'Black', BLBK: 'Black', RDBK: 'Red and Black',
  CYBK: 'Cyan and Black', YLBK: 'Yellow and Black', TAN: 'Tan', BRTN: 'Brown and Tan',
  BLU: 'Blue', BGE: 'Beige', DGRY: 'Dark Grey', LGRY: 'Light Grey', GRG: 'Grey',
  GRGY: 'Grey', OLV: 'Olive', WHT: 'White', BURG: 'Burgundy', CHK: 'Check',
  MRN: 'Maroon', NBLU: 'Navy Blue', GRY: 'Grey', BRN: 'Brown', CRM: 'Cream',
  MROS: 'Mellow Rose', GYNB: 'Grey and Navy Blue', DGBr: 'Dark Grey and Brown',
  DGBR: 'Dark Grey and Brown', BLGY: 'Blue and Grey', GYBL: 'Grey and Blue',
  AQBL: 'Aqua and Blue', BKBK: 'Black', BKCR: 'Black and Cream', GRGY: 'Grey',
  GGBK: 'Grey and Black', CGRY: 'Charcoal Grey', NBLU: 'Navy Blue', BRS: 'BRS',
};

function categoryFor(article, row, design) {
  const d = design.toLowerCase();
  const budget = String(row?.budgetCategory || '').toLowerCase();
  if (article === '4610' || budget === 'lifestyle') return ['Casual Shoes', 'Slip-On Casual Shoes'];
  if (budget === 'sports shoe' || d.includes('sports shoe') || article.startsWith('SGE')) return ['Sports Shoes', 'Sports Shoes'];
  if (budget === 'hawai' || article.startsWith('HGR')) return ['Hawai Slippers', 'Hawai Chappal'];
  if (d.includes('clog') || article === 'WC8844') return ['EVA Footwear', 'Clogs'];
  if (budget === 'eva' && d === '-') return ['EVA Footwear', 'EVA Slippers'];
  if (d === 'v-strap') return ['Sandals', 'V-Strap Sandals'];
  const designNames = {
    'semi covering': 'Semi-Covering Sandals', 'two strap': 'Two-Strap Sandals',
    'broad strap': 'Broad-Strap Sandals', 'disconnect': 'Disconnect Sandals',
    'kolhapuri': 'Kolhapuri Sandals', 'medium strap': 'Medium-Strap Sandals',
  };
  return ['Sandals', designNames[d] || (budget.startsWith('pu_') ? 'PU Sandals' : 'Sandals')];
}

const products = sourceRows.map(row => {
  const id = row.id;
  const article = String(row.articleNumber || '').toUpperCase();
  const skuParts = String(row.sku || '').split('-');
  const colorCode = String(skuParts[1] || '').toUpperCase();
  const articleRows = catalogue[article] || [];
  const designRows = articleRows.filter(item => !colorCode || item.color === colorCode);
  const catalogRow = designRows.find(item => item.design && item.design !== '-') || designRows[0] || articleRows.find(item => item.design && item.design !== '-') || articleRows[0];
  const design = String(catalogRow?.design || catalogRow?.budgetCategory || '').trim();
  const [category, subcategory] = categoryFor(article, catalogRow, design);
  const genderMatch = String(row.name || '').match(/^(Men's|Women's|Boy's)/i);
  const audience = genderMatch?.[1] || 'Men\'s';
  const oldNameTail = String(row.name || '').match(new RegExp(`${article}\\s+(.+?)(?:\\s+\\([^)]*\\))?$`, 'i'))?.[1]?.trim() || colorCode;
  const colorName = colors[colorCode] || oldNameTail || colorCode;
  const articleType = subcategory;
  const name = `${audience} ${articleType} - ${article} ${colorName}`.replace(/\s+/g, ' ').trim();
  const mrp = Number(row.mrp) || 0;
  const wholesale = Number((mrp * 0.68).toFixed(2));
  const image = exactImages[`${article}|${colorCode}`] || '';
  return {
    id, name, brand: 'WALKAROO', articleNumber: article, sku: row.sku,
    category, subcategory, type: articleType, material: catalogRow?.budgetCategory || '',
    description: `Walkaroo ${article}; ${audience} ${category}; ${colorName}; catalogue design: ${design || 'not specified'}.`,
    image, clearImage: image ? 'false' : 'true', price: wholesale.toFixed(2),
    wholesalePrice: wholesale.toFixed(2), wholesaleRate: wholesale.toFixed(2), mrp: mrp.toFixed(2),
    sizes: row.sizes, sizeSetLabel: row.sizeSetLabel, pairsPerSet: row.pairsPerSet,
    pairsPerBox: row.pairsPerBox, moq: row.moq, status: row.status || 'active',
    colorCode, colorName, gender: audience, catalogDesign: design,
  };
});

const metadataColumns = ['id','name','brand','articleNumber','category','subcategory','type','material','description','image','clearImage','price','wholesalePrice','wholesaleRate','mrp','sku','sizes','sizeSetLabel','pairsPerSet','pairsPerBox','moq','status'];
fs.writeFileSync('tmp/pdfs/walkaroo_catalog_corrections.csv', toCsv(products, metadataColumns), 'utf8');
fs.writeFileSync('tmp/pdfs/walkaroo_catalog_corrections.json', JSON.stringify({source: 'Walkaroo invoice rows + supplied catalogue', products, exactImages: Object.keys(exactImages).length, stockPolicy: 'metadata only; preserve existing stock and sizeSets'}, null, 2), 'utf8');
const summary = {};
for (const product of products) summary[product.category] = (summary[product.category] || 0) + 1;
console.log(JSON.stringify({products: products.length, exactImageProducts: products.filter(product => product.image).length, missingExactImages: products.filter(product => !product.image).map(product => product.id), categories: summary}, null, 2));
