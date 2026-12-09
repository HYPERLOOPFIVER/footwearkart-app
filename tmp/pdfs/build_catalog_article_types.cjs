const fs=require('fs'),zlib=require('zlib');
const pdf=fs.readFileSync('catalouge and image of product/walkaroo.pdf').toString('latin1');
const objects=new Map();for(const m of pdf.matchAll(/(\d+)\s+\d+\s+obj([\s\S]*?)endobj/g))objects.set(+m[1],m[2]);
function a85(b){let t=b.toString('latin1').replace(/\s/g,'').replace(/~>[\s\S]*$/,'');let out=[];for(let i=0;i<t.length;){if(t[i]==='z'){out.push(0,0,0,0);i++;continue;}let n=Math.min(5,t.length-i);if(n===1)break;let v=0;for(let j=0;j<5;j++)v=v*85+(j<n?t.charCodeAt(i+j)-33:84);v>>>=0;out.push((v>>>24)&255,(v>>>16)&255,(v>>>8)&255,v&255);i+=n;}return Buffer.from(out)}
function stream(n){let o=objects.get(n);if(!o)return'';let i=o.indexOf('stream')+6;if(o[i]==='\r')i++;if(o[i]==='\n')i++;let b=Buffer.from(o.slice(i,o.lastIndexOf('endstream')).replace(/[\r\n]+$/,''),'latin1');if(/ASCII85Decode/.test(o))b=a85(b);if(/FlateDecode/.test(o))b=zlib.inflateSync(b);return b.toString('latin1')}
function unescapePdf(v){return v.replace(/\\([\\()])/g,'$1')}
const pages=[];let page=0;
for(const [id,o]of objects){if(!/\/Type\s*\/Page\b/.test(o))continue;page++;const c=o.match(/\/Contents\s+(\d+)\s+\d+\s+R/);if(!c)continue;const t=stream(+c[1]);const cells=[];
 for(const m of t.matchAll(/q\s*1 0 0 1\s+([\d.-]+)\s+([\d.-]+)\s+cm\s*q\s*0 0 0 rg\s*BT([\s\S]*?)ET\s*Q\s*Q/g)){
   const x=+m[1],y=+m[2];const values=[...m[3].matchAll(/\(([^()]*)\) Tj/g)].map(z=>unescapePdf(z[1]));if(values.length)cells.push({x,y,text:values.join(' ').replace(/\s+/g,' ').trim()});
 }
 const rows=new Map();for(const cell of cells){const key=cell.y.toFixed(1);if(!rows.has(key))rows.set(key,{});const row=rows.get(key);row[cell.x.toFixed(1)]=cell.text;}
 for(const row of rows.values())if(/^[A-Z0-9]{3,12}$/.test(row['3.0']||'')&&row['64.2'])pages.push({page,article:row['3.0'],color:row['64.2'],gender:row['111.0']||'',budgetCategory:row['165.0']||'',design:row['222.6']||'',brand:row['287.4']||'',size:row['348.6']||'',sourceCategory:row['382.8']||''});
}
function parseCsv(text){const rows=[];let row=[],cell='',quoted=false;for(let i=0;i<text.length;i++){const c=text[i];if(c==='"'&&text[i+1]==='"'&&quoted){cell+='"';i++;}else if(c==='"')quoted=!quoted;else if(c===','&&!quoted){row.push(cell);cell='';}else if((c==='\n'||c==='\r')&&!quoted){if(c==='\r'&&text[i+1]==='\n')i++;row.push(cell);if(row.some(x=>x.trim()))rows.push(row);row=[];cell='';}else cell+=c;}row.push(cell);if(row.some(x=>x.trim()))rows.push(row);const headers=rows.shift()?.map(x=>x.trim().replace(/^\uFEFF/,''))||[];return rows.map(cells=>Object.fromEntries(headers.map((header,i)=>[header,(cells[i]||'').trim()])));}
const targets=new Set();
for(const file of ['tmp/pdfs/first_invoice_products.csv','tmp/pdfs/remaining_invoice_import.csv'])for(const row of parseCsv(fs.readFileSync(file,'utf8')))if(row.articleNumber)targets.add(row.articleNumber.toUpperCase());
const products={};for(const row of pages){if(!targets.has(row.article))continue;(products[row.article]??=[]).push(row)}
fs.writeFileSync('tmp/pdfs/catalogue_article_rows.json',JSON.stringify(products,null,2));
console.log(JSON.stringify({rows:pages.length,articles:Object.keys(products).length,sample:products.SGE21012?.slice(0,2)},null,2));
