const fs=require('fs');
const src=fs.readFileSync('tmp/pdfs/build_remaining_invoices.py','utf8');
const block=src.match(/rows\s*=\s*\[([\s\S]*?)\n\]/)[1];
const re=/\('([^']+)','([^']+)','([^']+)','([^']+)','([^']+)',(\d+),(\d+),(\d+)\)/g;
const totals={};
for(const m of block.matchAll(re)){const t=totals[m[1]]||(totals[m[1]]={lines:0,boxes:0,pairs:0});t.lines++;t.boxes+=+m[7];t.pairs+=+m[8];}
totals['532'].pairs+=30;totals['532'].boxes+=1;totals['532'].lines+=1; // page 2 row 15, WGR53059 BLK 06X10
console.log(totals);
