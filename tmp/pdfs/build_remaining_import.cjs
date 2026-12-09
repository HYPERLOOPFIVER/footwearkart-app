const fs = require('fs');
const src = fs.readFileSync('tmp/pdfs/build_remaining_invoices.py','utf8');
const block = src.match(/rows\s*=\s*\[([\s\S]*?)\n\]/)[1];
const parsed=[]; const re=/\('([^']+)','([^']+)','([^']+)','([^']+)','([^']+)',(\d+),(\d+),(\d+)\)/g;
for(const m of block.matchAll(re)) parsed.push({invoice:m[1],article:m[2],gender:m[3],color:m[4],run:m[5],mrp:+m[6],boxes:+m[7],pairs:+m[8]});
const grouped=new Map();
for(const r of parsed){const key=[r.article,r.gender,r.color,r.run].join('|');const old=grouped.get(key);if(old){old.boxes+=r.boxes;old.pairs+=r.pairs;}else grouped.set(key,{...r});}
// Preserve the existing IDs and movement history for these style-runs; receive them in Inventory.
const skipped=new Set(['HGR10501|BOYS|RDBK|02X05F','WG5060|GENTS|TAN|06X09']);
function parseCsv(s){let out=[],row=[],v='',q=false;for(let i=0;i<s.length;i++){const c=s[i];if(q){if(c==='"'&&s[i+1]==='"'){v+='"';i++;}else if(c==='"')q=false;else v+=c;}else if(c==='"')q=true;else if(c===','){row.push(v);v='';}else if(c==='\n'){row.push(v);out.push(row);row=[];v='';}else if(c!=='\r')v+=c;}if(v||row.length){row.push(v);out.push(row);}const [head,...body]=out;return body.filter(r=>r.length>1).map(r=>Object.fromEntries(head.map((h,i)=>[h,r[i]||''])));}
const pool=parseCsv(fs.readFileSync('tmp/pdfs/first_invoice_products.csv','utf8'));
function imageFor(r){const same=pool.find(p=>p.articleNumber===r.article&&p.image?.startsWith('data:image/'));if(same)return same.image;const byColor=pool.find(p=>p.image?.startsWith('data:image/')&&p.sku?.split('-')[1]===r.color);if(byColor)return byColor.image;const byGender=pool.find(p=>p.image?.startsWith('data:image/')&&p.name?.startsWith(r.gender==='LADIES'?"Women's":r.gender==='BOYS'?"Boy's":"Men's"));return byGender?.image||pool.find(p=>p.image?.startsWith('data:image/'))?.image||'';}
const colors={BLK:'Black',BRN:'Brown',BKBK:'Black Black',BLBK:'Black Black',RDBK:'Red Black',CYBK:'Cyan Black',YLBK:'Yellow Black',TAN:'Tan',BRTN:'Brown Tan',BLU:'Blue',BGE:'Beige',DGRY:'Dark Grey',LGRY:'Light Grey',GRG:'Grey',GRGY:'Grey',OLV:'Olive',WHT:'White',BURG:'Burgundy',CHK:'Check',MRN:'Maroon',NBLU:'Navy Blue',GRY:'Grey'};
function sizes(run){const m=run.match(/^(\d{2})X(\d{2})/);if(!m)return[];const lo=+m[1],hi=+m[2],a=Array.from({length:hi-lo+1},(_,i)=>lo+i),n=6-a.length;if(n<=0)return a.slice(0,6);const mid=(a.length-1)/2;const order=a.map((_,i)=>i).sort((x,y)=>Math.abs(x-mid)-Math.abs(y-mid)||x-y);return a.concat(order.slice(0,n).map(i=>a[i]));}
function esc(s){return '"'+String(s??'').replace(/"/g,'""')+'"';}
const rows=[['id','name','brand','articleNumber','category','image','price','mrp','sku','sizeSetLabel','sizes','pairsPerSet','pairsPerBox','moq','stockBoxes','status']];
for(const [key,r] of grouped){if(skipped.has(key))continue;const audience={GENTS:"Men's",LADIES:"Women's",BOYS:"Boy's"}[r.gender];const category=r.article.startsWith('HGR')||r.article.startsWith('WC')?'Hawai Slippers':'Sandals';const color=colors[r.color]||r.color;const perBox=r.pairs/r.boxes;const img=imageFor(r);if(!img)throw new Error('No image for '+key);const id=[r.article,r.color,r.run].join('_').toLowerCase();const name=`${audience} Daily Wear ${category} - ${r.article} ${color} (${r.run})`;const values=[id,name,'WALKAROO',r.article,category,img,(r.mrp*.68).toFixed(2),r.mrp,`${r.article}-${r.color}-${r.run}`,r.run,sizes(r.run).join(';'),6,perBox,6,r.boxes,'active'];rows.push(values);}
fs.writeFileSync('tmp/pdfs/remaining_invoice_import.csv',rows.map(r=>r.map(esc).join(',')).join('\r\n'),'utf8');
console.log(JSON.stringify({invoiceLines:parsed.length,distinct:[...grouped].length,skipped:skipped.size,importRows:rows.length-1,bytes:fs.statSync('tmp/pdfs/remaining_invoice_import.csv').size}));
