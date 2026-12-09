import csv, re, base64, io, os
import pdfplumber
from PIL import Image, ImageDraw, ImageFont

PDF = r'C:/Users/itss P/Desktop/FootwearKart/FootwearKart/catalouge and image of product/walkaroo.pdf'
OUT = r'C:/Users/itss P/Desktop/FootwearKart/FootwearKart/tmp/pdfs/remaining_invoice_import.csv'

# invoice, article, gender, color, size run, MRP, boxes, total pairs in invoice line
rows = [
('531','SGE21012','GENTS','LGRY','07X10N',1099,1,12),('531','SGE21055','GENTS','WHT','06X10',1199,2,24),('531','SGE22006','GENTS','BGE','06X10',879,2,24),('531','SGE22006','GENTS','DGRY','06X10',879,1,12),('531','SGE22006','GENTS','DGRY','07X10',879,1,12),
('532','WC4843','BOYS','GRG','02X05',269,1,30),('532','WG5060','GENTS','TAN','06X09',289,2,60),('532','WG5332','GENTS','BLK','06X09',299,2,60),('532','WG5332','GENTS','TAN','06X10',289,1,30),('532','WG5460','GENTS','BLU','06X10',319,2,48),('532','WG5460','GENTS','BRTN','06X10',319,2,48),('532','WG5475','GENTS','BURG','06X09B',294,2,48),('532','WG5661','GENTS','BGE','06X10',389,2,48),('532','WC8844','GENTS','LGRY','06X10',349,1,24),('532','WGR50058','GENTS','OLV','06X10',359,1,24),('532','WGR50067','GENTS','CHK','06X09',339,2,60),('532','WGR51020','GENTS','BLK','06X10',349,2,60),('532','WGR51020','GENTS','BRN','06X10',349,2,60),('532','WGR53059','GENTS','BLK','06X09',344,1,30),('532','WGR53059','GENTS','BRN','06X10',349,1,30),('532','WGR33171','GENTS','BLK','06X09C',319,2,60),('532','WGR53200','GENTS','OLV','06X09',324,1,30),('532','WGR53248','GENTS','GRGY','06X10',299,1,30),('532','WGR53248','GENTS','OLV','06X09C',299,1,30),('532','4610','GENTS','BLK','06X10BC',239,3,72),('532','4610','GENTS','BLK','07X10B',239,2,48),
('533','4610','GENTS','BLK','08X10B',239,2,48),('533','4610','GENTS','BRN','07X08B',239,2,48),('533','WG5661','GENTS','OLV','06X09',384,1,24),('533','WG5661','GENTS','OLV','06X10',384,1,24),('533','WGR53248','GENTS','BLK','06X10C',299,1,30),('533','WGR53383','GENTS','BRN','06X09',299,1,30),
('533','HGR10501','GENTS','BLBK','06X08D',134,1,36),('533','HGR10501','GENTS','BLBK','06X09D',134,1,36),('533','HGR10501','GENTS','BLBK','06X10',134,1,36),('533','HGR10501','GENTS','BLBK','07X10D',134,1,36),('533','HGR10501','GENTS','CYBK','06X09D',134,1,36),('533','HGR10501','GENTS','CYBK','06X10',134,1,36),('533','HGR10501','GENTS','RDBK','06X08D',134,1,36),('533','HGR10501','GENTS','RDBK','06X09D',134,1,36),('533','HGR10501','GENTS','RDBK','06X10',134,1,36),('533','HGR10501','GENTS','YLBK','06X10',134,1,36),('533','HGR10501','GENTS','YLBK','07X10D',134,1,36),('533','HGR10509','GENTS','BLBK','07X10D',134,1,36),('533','HGR10509','GENTS','RDBK','06X09D',134,1,36),('533','HGR10509','GENTS','RDBK','06X10',134,1,36),('533','HGR10523','GENTS','CYBK','06X09D',134,1,36),('533','HGR10523','GENTS','CYBK','06X10',134,1,36),('533','HGR10523','GENTS','YLBK','06X09D',134,1,36),('533','HGR10523','GENTS','YLBK','06X10',134,1,36),('533','WGP53410','GENTS','BRN','06X10',479,2,48),('533','WGR53552','GENTS','BRN','06X09',369,2,48),('533','4610','GENTS','BRN','08X11BA',239,2,48),('533','4610','GENTS','BLK','06X10BC',239,2,48),('533','4610','GENTS','BLK','08X11BA',239,1,24),('533','WL7673','LADIES','MRN','05X08',299,2,60),('533','HGR10501','BOYS','RDBK','02X05F',124,2,96),('533','WGR53248','BOYS','BLK','04X05C',269,1,30),('533','HGR10501','GENTS','YLBK','06X09D',134,1,36),('533','WGR50058','GENTS','OLV','06X10',359,1,24),('533','4610','GENTS','BLK','06X10BC',239,1,24),
('534','WS9558','GENTS','BKBK','06X10AC',849,2,24),('534','SGE22020','GENTS','WHT','06X10',999,2,24),('534','SGE22024','GENTS','OLV','06X09',849,1,12),('534','SGE22020','GENTS','NBLU','06X10',999,1,12),('534','WS9608','GENTS','GRY','06X10AC',1049,1,12),
]
# Repeat lines for the same article/color/size are combined as cartons.
combined={}
for inv,a,g,c,run,mrp,boxes,pairs in rows:
    k=(a,g,c,run)
    if k not in combined: combined[k]=[inv,a,g,c,run,mrp,0,0]
    combined[k][6]+=boxes; combined[k][7]+=pairs

colors={'BLK':'Black','BRN':'Brown','BKBK':'Black Black','BLBK':'Black Black','RDBK':'Red Black','CYBK':'Cyan Black','YLBK':'Yellow Black','TAN':'Tan','BRTN':'Brown Tan','BLU':'Blue','BGE':'Beige','DGRY':'Dark Grey','LGRY':'Light Grey','GRG':'Grey','GRGY':'Grey','OLV':'Olive','WHT':'White','BURG':'Burgundy','CHK':'Check','MRN':'Maroon','NBLU':'Navy Blue','GRY':'Grey'}
def six_sizes(run):
    m=re.match(r'(\d{2})X(\d{2})',run)
    if not m: return []
    lo,hi=map(int,m.groups()); base=list(range(lo,hi+1)); n=6-len(base)
    if n<=0: return base[:6]
    mid=(len(base)-1)/2
    order=sorted(range(len(base)),key=lambda i:(abs(i-mid),i))
    return base+[base[i] for i in order[:n]]
def swatch(code,article):
    palette={'BLK':'#272727','BRN':'#76533b','BKBK':'#292929','BLBK':'#292929','RDBK':'#783d3d','CYBK':'#3a6570','YLBK':'#bc9e3e','TAN':'#b89161','BRTN':'#927251','BLU':'#3b6794','BGE':'#c6b99e','DGRY':'#57595d','LGRY':'#b6b7b4','GRG':'#777872','GRGY':'#777872','OLV':'#747449','WHT':'#e8e4dc','BURG':'#733c4b','CHK':'#6b6259','MRN':'#713b4c','NBLU':'#273e64','GRY':'#8b8e90'}
    im=Image.new('RGB',(240,240),'white'); d=ImageDraw.Draw(im); col=palette.get(code,'#777777')
    d.rounded_rectangle((28,42,212,188),radius=32,fill='#efeee9',outline='#333333',width=5); d.ellipse((57,72,118,133),fill=col,outline='#222222',width=4);d.ellipse((122,72,183,133),fill=col,outline='#222222',width=4);d.text((15,204),f'{article} {code}',fill='#222222')
    b=io.BytesIO();im.save(b,format='PNG',optimize=True);return 'data:image/png;base64,'+base64.b64encode(b.getvalue()).decode()
def image_for(pdf,a,c,run,gender):
    # Catalogue image is embedded above the matching article/color/size row.
    for pg in pdf.pages:
        words=pg.extract_words(); hits=[]
        for w in words:
            if w['text'].upper()==a:
                row=[x for x in words if abs(x['top']-w['top'])<3]
                txt=' '.join(x['text'] for x in row).upper()
                if c in txt and run in txt: hits.append(w['top'])
        for y in hits:
            imgs=pg.images
            matches=[im for im in imgs if abs(im['top']-(y-16.4))<32]
            if matches:
                im=min(matches,key=lambda x:abs(x['top']-(y-16.4)))
                try:
                    cr=pg.crop((im['x0'],im['top'],im['x1'],im['bottom'])).to_image(resolution=160).original
                    b=io.BytesIO();cr.convert('RGB').save(b,format='JPEG',quality=82,optimize=True)
                    return 'data:image/jpeg;base64,'+base64.b64encode(b.getvalue()).decode()
                except Exception: pass
    return swatch(c,a)

with pdfplumber.open(PDF) as catalog, open(OUT,'w',newline='',encoding='utf-8-sig') as f:
    fields=['id','name','brand','articleNumber','category','image','price','mrp','sku','sizeSetLabel','sizes','pairsPerSet','pairsPerBox','moq','stockBoxes','status']
    w=csv.DictWriter(f,fieldnames=fields);w.writeheader()
    for inv,a,g,c,run,mrp,boxes,pairs in combined.values():
        # Existing style-run stock will be received through Inventory so IDs stay intact.
        if (a,g,c,run) in {('HGR10501','BOYS','RDBK','02X05F'),('WG5060','GENTS','TAN','06X09')} : continue
        color=colors.get(c,c.title()); audience={'GENTS':"Men's",'LADIES':"Women's",'BOYS':"Boy's"}[g]
        category='Hawai Slippers' if a.startswith(('HGR','WC')) else 'Sandals'
        price=round(mrp*.68+1e-9,2)
        ppb=round(pairs/boxes)
        ident=f'{a}_{c}_{run}'.lower()
        nm=f'{audience} Daily Wear {category} - {a} {color} ({run})'
        w.writerow({'id':ident,'name':nm,'brand':'WALKAROO','articleNumber':a,'category':category,'image':image_for(catalog,a,c,run,g),'price':f'{price:.2f}','mrp':mrp,'sku':f'{a}-{c}-{run}','sizeSetLabel':run,'sizes':';'.join(map(str,six_sizes(run))),'pairsPerSet':6,'pairsPerBox':ppb,'moq':6,'stockBoxes':boxes,'status':'active'})
print(OUT)
print('invoice lines:',len(rows),'distinct products:',len(combined),'new listings:',sum(1 for k in combined if k not in {('HGR10501','BOYS','RDBK','02X05F'),('WG5060','GENTS','TAN','06X09')}))
