const fs=require('fs');
function parse(s){let out=[],row=[],v='',q=false;for(let i=0;i<s.length;i++){const c=s[i];if(q){if(c==='"'&&s[i+1]==='"'){v+='"';i++;}else if(c==='"')q=false;else v+=c;}else if(c==='"')q=true;else if(c===','){row.push(v);v='';}else if(c==='\n'){row.push(v);out.push(row);row=[];v='';}else if(c!=='\r')v+=c;}if(v||row.length){row.push(v);out.push(row);}const [h,...b]=out;return b.filter(r=>r.length>1).map(r=>Object.fromEntries(h.map((x,i)=>[x,r[i]||''])));}
const src=parse(fs.readFileSync('tmp/pdfs/remaining_invoice_import.csv','utf8'));
const p=src.find(x=>x.articleNumber==='WGR53059'&&x.sku==='WGR53059-BLK-06X09');
if(!p)throw Error('Source image row not found');
p.id='wgr53059_blk_06x10';p.name="Men's Daily Wear Sandals - WGR53059 Black (06X10)";p.sku='WGR53059-BLK-06X10';p.sizeSetLabel='06X10';p.sizes='6;7;8;9;10;8';p.stockBoxes='1';
const keys=['id','name','brand','articleNumber','category','image','price','mrp','sku','sizeSetLabel','sizes','pairsPerSet','pairsPerBox','moq','stockBoxes','status'];
function e(x){return '"'+String(x??'').replace(/"/g,'""')+'"'}
fs.writeFileSync('tmp/pdfs/missing_invoice_line.csv',keys.map(e).join(',')+'\r\n'+keys.map(k=>e(p[k])).join(',')+'\r\n','utf8');console.log({sku:p.sku,price:p.price,stockBoxes:p.stockBoxes,image:p.image.length});
