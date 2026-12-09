import pdfplumber, glob, csv, base64, io, os, re
from PIL import Image, ImageDraw, ImageFont
pdf=glob.glob(r'C:/Users/itss P/Desktop/FootwearKart/FootwearKart/catalouge and image of product/walkaroo.pdf')[0]
out=r'C:/Users/itss P/Desktop/FootwearKart/FootwearKart/tmp/pdfs/first_invoice_products.csv'
items=[
('WGP53410','OLV','Olive','GENTS','Sandals','06X10',479,268.35,24,10,'official','https://www.walkaroo.in/cdn/shop/files/WGP53410-OLIVE-GENTS_0b87feae-f3ed-4f7f-ad4c-cab242583af4.jpg?v=1786511339&width=1080'),
('WL7200','BLK','Black','LADIES','Sandals','05X08',299,180.40,30,63,'pdf',''),
('WL7200','BRS','BRS','LADIES','Sandals','05X08',299,180.40,30,63,'pdf',''),
('WLR70401','BRN','Brown','LADIES','Sandals','05X08',279,168.33,30,149,'pdf',''),
('WLR70401','CRM','Cream','LADIES','Sandals','05X08',279,168.33,60,149,'pdf',''),
('WGP53408','BRTN','Brown Tan','GENTS','Sandals','06X10',489,273.96,24,9,'pdf',''),
('WC4805','GYNB','Grey Navy Blue','GENTS','Hawai Slippers','06X10',229,138.16,30,44,'pdf',''),
('HGR10501','RDBK','Red Black','BOYS','Hawai Slippers','02X05F',124,74.81,48,88,'pdf',''),
('FGR42203','DGBR','Dark Grey Brown','GENTS','Hawai Slippers','06X10',359,216.60,30,112,'pdf',''),
('WGR50041','BLGY','Blue Grey','GENTS','Sandals','06X10',279,168.33,30,117,'pdf',''),
('WGR50041','BRN','Brown','GENTS','Sandals','06X10',279,168.33,30,118,'pdf',''),
('WGR53378','BLK','Black','GENTS','Sandals','06X08',279,168.33,30,137,'pdf',''),
('WLR72048','MROS','Mellow Rose','LADIES','Sandals','05X08',279,168.33,30,153,'official','https://www.walkaroo.in/cdn/shop/files/WLR72048-MELLOW-ROSE-LADIES.jpg?v=1786511196&width=1080'),
('GG5688','BRN','Brown','GENTS','Sandals','06X09',309,186.43,48,62,'pdf',''),
('GG5688','TAN','Tan','GENTS','Sandals','06X09',309,186.43,24,62,'swatch',''),
('WG5661','LTBL','Light Blue','GENTS','Sandals','06X10',389,234.70,24,58,'swatch',''),
('WG5060','TAN','Tan','GENTS','Sandals','06X10',289,174.36,30,49,'pdf',''),
('WGP53190','OLV','Olive','GENTS','Sandals','06X10',599,335.58,24,6,'pdf',''),
('WGR53383','BKCR','Black Cream','GENTS','Sandals','06X09',299,180.40,30,137,'swatch',''),
]
def photo_data(item,pdfdoc):
 a,c,n,g,cat,run,mrp,price,ppb,pn,kind,url=item
 if kind=='official': return url
 if kind=='pdf':
  p=pdfdoc.pages[pn-1]; words=p.extract_words(); hits=[]
  size=run
  for w in words:
   if w['text'].upper()==a:
    y=w['top']; row=[x for x in words if abs(x['top']-y)<3]
    txt=' '.join(x['text'] for x in row).upper()
    if c in txt and size in txt: hits.append((y,txt))
  if hits:
   y=hits[0][0]; imgs=p.images
   matches=[im for im in imgs if abs(im['top']-(y-16.4))<25]
   if matches:
    im=min(matches,key=lambda x:abs(x['top']-(y-16.4)))
    cr=p.crop((im['x0'],im['top'],im['x1'],im['bottom'])).to_image(resolution=160).original
    b=io.BytesIO(); cr.convert('RGB').save(b,format='JPEG',quality=82,optimize=True)
    return 'data:image/jpeg;base64,'+base64.b64encode(b.getvalue()).decode()
 # Color swatch placeholder when the catalogue has no matching photo.
 cols={'BRN':'#75513a','TAN':'#c39a69','LTBL':'#78bde5','BKCR':'#282828'}
 im=Image.new('RGB',(240,240),cols.get(c,'#999999')); d=ImageDraw.Draw(im)
 d.rounded_rectangle((44,78,196,166),radius=36,fill='#f6f4ef',outline='#222222',width=5)
 d.ellipse((65,101,115,151),fill=cols.get(c,'#999999'),outline='#222222',width=3); d.ellipse((125,101,175,151),fill=cols.get(c,'#999999'),outline='#222222',width=3)
 try:fnt=ImageFont.truetype('arial.ttf',18)
 except:fnt=ImageFont.load_default()
 d.text((16,198),a+'  '+c,fill='#111111',font=fnt)
 b=io.BytesIO();im.save(b,format='PNG',optimize=True)
 return 'data:image/png;base64,'+base64.b64encode(b.getvalue()).decode()
def sizes(run):
 m=re.match(r'(\d{2})X(\d{2})',run); lo,hi=map(int,m.groups()); base=list(range(lo,hi+1)); n=6-len(base)
 if n<=0:return base[:6]
 mid=(len(base)-1)/2
 order=sorted(range(len(base)),key=lambda i:(abs(i-mid),i))
 return base+[base[i] for i in order[:n]]
with pdfplumber.open(pdf) as d:
 with open(out,'w',newline='',encoding='utf-8-sig') as f:
  fields=['id','name','brand','articleNumber','category','image','price','mrp','sku','sizeSetLabel','sizes','pairsPerSet','pairsPerBox','moq','status']
  w=csv.DictWriter(f,fieldnames=fields);w.writeheader()
  for it in items:
   a,c,col,g,cat,run,mrp,price,ppb,pn,kind,url=it
   display='Olive Cream' if (a,c)==('WGR53462','OLCR') else col
   if (a,c)==('WGR53410','OLV'): continue
   nm=f"Men's Daily Wear Sandals - {a} {display}" if g=='GENTS' else (f"Women's Daily Wear Sandals - {a} {display}" if g=='LADIES' else f"Boy's Hawai Slippers - {a} {display}")
   sku=f'{a}-{c}-{run}'
   img=photo_data(it,d)
   w.writerow({'id':f'{a.lower()}_{c.lower()}','name':nm,'brand':'WALKAROO','articleNumber':a,'category':cat,'image':img,'price':price,'mrp':mrp,'sku':sku,'sizeSetLabel':run,'sizes':';'.join(map(str,sizes(run))),'pairsPerSet':6,'pairsPerBox':ppb,'moq':6,'status':'active'})
print(out)
print('data rows',len(items)-1)
