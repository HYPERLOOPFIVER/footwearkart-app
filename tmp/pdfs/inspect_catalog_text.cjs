const fs=require('fs'),zlib=require('zlib');
const pdf=fs.readFileSync('catalouge and image of product/walkaroo.pdf').toString('latin1');
const objects=new Map();for(const m of pdf.matchAll(/(\d+)\s+\d+\s+obj([\s\S]*?)endobj/g))objects.set(+m[1],m[2]);
function a85(b){let t=b.toString('latin1').replace(/\s/g,'').replace(/~>[\s\S]*$/,'');let out=[];for(let i=0;i<t.length;){if(t[i]==='z'){out.push(0,0,0,0);i++;continue;}let n=Math.min(5,t.length-i);if(n===1)break;let v=0;for(let j=0;j<5;j++)v=v*85+(j<n?t.charCodeAt(i+j)-33:84);v>>>=0;out.push((v>>>24)&255,(v>>>16)&255,(v>>>8)&255,v&255);i+=n;}return Buffer.from(out)}
function stream(n){let o=objects.get(n);if(!o)return'';let i=o.indexOf('stream')+6;if(o[i]==='\r')i++;if(o[i]==='\n')i++;let b=Buffer.from(o.slice(i,o.lastIndexOf('endstream')).replace(/[\r\n]+$/,''),'latin1');if(/ASCII85Decode/.test(o))b=a85(b);if(/FlateDecode/.test(o))b=zlib.inflateSync(b);return b.toString('latin1')}
const wanted=new Set(process.argv.slice(2).map(x=>x.toUpperCase()));let page=0;
for(const [id,o] of objects){if(!/\/Type\s*\/Page\b/.test(o))continue;page++;let c=o.match(/\/Contents\s+(\d+)\s+\d+\s+R/);if(!c)continue;let t=stream(+c[1]);const found=[...wanted].filter(a=>t.includes(`(${a}) Tj`));if(!found.length)continue;console.log('\nPAGE',page,'ARTICLES',found.join(','));
 for(const [row,body] of t.split(/(?=q\s*\.1 0 0 1)/).entries())if([...wanted].some(a=>body.includes(`(${a}) Tj`)))console.log(body.slice(0,1800).replace(/[^\x20-\x7e\r\n]/g,'.'));
}
