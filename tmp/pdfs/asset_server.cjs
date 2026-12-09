const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');

const root = process.cwd();
const cropRoot = path.join(root, 'tmp', 'pdfs', 'invoice-product-crops');
const csvFile = path.join(root, 'tmp', 'pdfs', 'first_invoice_products.csv');

function parseCsv(source) {
  const rows = [];
  let row = [], value = '', quoted = false;
  for (let i = 0; i < source.length; i++) {
    const char = source[i];
    if (quoted) {
      if (char === '"' && source[i + 1] === '"') { value += '"'; i++; }
      else if (char === '"') quoted = false;
      else value += char;
    } else if (char === '"') quoted = true;
    else if (char === ',') { row.push(value); value = ''; }
    else if (char === '\n') { row.push(value); rows.push(row); row = []; value = ''; }
    else if (char !== '\r') value += char;
  }
  if (value || row.length) { row.push(value); rows.push(row); }
  const [headers, ...data] = rows;
  return data.filter((item) => item.length > 1).map((item) => Object.fromEntries(headers.map((key, i) => [key, item[i] || ''])));
}

function imageData(file, mime = 'image/jpeg') {
  return `data:${mime};base64,${fs.readFileSync(file).toString('base64')}`;
}

const products = parseCsv(fs.readFileSync(csvFile, 'utf8'));
const firstInvoice = {};
for (const product of products) {
  const [, color] = String(product.sku || '').split('-');
  if (color && product.image?.startsWith('data:image/')) firstInvoice[`${product.articleNumber}|${color}`] = product.image;
}

const crops = {};
for (const file of fs.readdirSync(cropRoot).filter((name) => name.endsWith('.jpg'))) {
  crops[file.replace(/\.jpg$/i, '')] = imageData(path.join(cropRoot, file));
}
crops['gg5688-brown'] = imageData(path.join(root, 'tmp', 'pdfs', 'GG5688-Brown.jpg'));

// Use matching catalogue-family photos where a specific colour row has no printed photo.
const firstOverrides = {
  'WGP53410|OLV': crops['wgp53410-olv-catalog'],
  'WLR72048|MROS': crops['wlr72048-mros-catalog'],
  'GG5688|TAN': crops['gg5688-brown'],
};
Object.assign(firstInvoice, firstOverrides);

const payload = JSON.stringify({ firstInvoice, crops });
const server = http.createServer((request, response) => {
  if (request.url !== '/assets.json') {
    response.writeHead(404, { 'content-type': 'text/plain' });
    response.end('Not found');
    return;
  }
  response.writeHead(200, { 'content-type': 'application/json; charset=utf-8', 'access-control-allow-origin': '*' });
  response.end(payload);
});
server.listen(47831, '127.0.0.1', () => console.log(`Invoice image assets ready: ${Object.keys(firstInvoice).length} first-invoice images and ${Object.keys(crops).length} catalogue crops`));
