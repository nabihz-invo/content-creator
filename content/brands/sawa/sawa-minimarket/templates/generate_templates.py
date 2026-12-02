import json, datetime
LG='../assets/logo/sawa-logo-green.png'
LW='../assets/logo/sawa-logo-white.png'
SALAD='../assets/photos/demo-salad.jpg'
DOTS='../assets/graphics/dots-arc.svg'
STAR='../assets/graphics/starburst.svg'
WAVE='../assets/graphics/wave-white.svg'
SWOOSH='../assets/graphics/swoosh-red.svg'
GEO='../assets/graphics/pattern-geo.svg'
DARK='#173006'; TXT='#1E2A12'; RED='#D7173A'; LIME='#95BF1F'
out='./'

def page(title,w,h,body):
    return f'''<!doctype html>
<html lang="ar" dir="rtl">
<head>
<meta charset="utf-8">
<title>{title}</title>
<script src="./support.js"></script>
</head>
<body>
<x-dc>
<helmet>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Cairo:wght@400;600;700;800;900&amp;display=swap">
<style>
body{{margin:0}}
a{{color:#D7173A}}a:hover{{color:#A50F2B}}
.geo{{background-color:#ffffff;background-image:url({GEO});background-size:120px 120px}}
</style>
</helmet>
{body}
</x-dc>
<script type="text/x-dc" data-dc-script data-props='{{"$preview":{{"width":{w},"height":{h}}}}}'>
class Component extends DCLogic {{
renderVals() {{
return {{}};
}}
}}
</script>
</body>
</html>
'''

def root(inner,bg='background-color: #95BF1F',w=1080,h=1080,cls=''):
    c=f' class="{cls}"' if cls else ''
    return f'<div{c} style="position: relative; width: {w}px; height: {h}px; overflow: hidden; font-family: \'Cairo\', sans-serif; direction: rtl; {bg}; color: {DARK}">\n{inner}\n</div>'

def pin(col=RED,s=40): return f'<svg aria-hidden="true" width="{s}" height="{s}" viewBox="0 0 24 24" fill="none" stroke="{col}" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 22s7-6.2 7-12a7 7 0 1 0-14 0c0 5.8 7 12 7 12z"></path><circle cx="12" cy="10" r="2.6"></circle></svg>'
def chat(col=RED,s=44): return f'<svg aria-hidden="true" width="{s}" height="{s}" viewBox="0 0 24 24" fill="none" stroke="{col}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20.5 11.6a8.5 8.5 0 0 1-12.6 7.4L3.5 20.5l1.5-4.3A8.5 8.5 0 1 1 20.5 11.6z"></path><path d="M9.2 8.4c.2 3.2 3 6 6.3 6.3l1-1.5-1.9-1-.9.8a4.6 4.6 0 0 1-2.4-2.4l.8-.9-1-1.9z"></path></svg>'
def cal(col=DARK): return f'<svg aria-hidden="true" width="36" height="36" viewBox="0 0 24 24" fill="none" stroke="{col}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="5" width="18" height="16" rx="2"></rect><path d="M16 3v4M8 3v4M3 10h18"></path></svg>'
def clock(col=DARK): return f'<svg aria-hidden="true" width="36" height="36" viewBox="0 0 24 24" fill="none" stroke="{col}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"></circle><path d="M12 7v5l3 2"></path></svg>'

def footer(txt=TXT,acc=RED,bottom=40):
    return f'''<div style="position: absolute; left: 56px; right: 56px; bottom: {bottom}px; display: flex; align-items: center; justify-content: space-between; gap: 24px">
<div style="display: flex; align-items: center; gap: 10px; font-size: 30px; font-weight: 700; color: {txt}">{pin(acc)}<span>حومين الفوقا – طريق عام عربصاليم</span></div>
<div style="display: flex; align-items: center; gap: 12px; font-size: 40px; font-weight: 800; color: {acc}; direction: ltr">{chat(acc)}<span>81 982379</span></div>
</div>'''

def badge(price,pos,size=280,sub=None,fs=None):
    fs=fs or int(size*0.36)
    s=f'<div style="font-size: {int(size*0.1)}px; font-weight: 700; line-height: 1.1">{sub}</div>' if sub else ''
    return f'''<div style="position: absolute; {pos}; width: {size}px; height: {size}px; transform: rotate(-8deg)">
<img src="{STAR}" alt="" aria-hidden="true" style="position: absolute; inset: 0; width: 100%; height: 100%">
<div style="position: absolute; inset: 0; display: flex; flex-direction: column; align-items: center; justify-content: center; color: #ffffff; text-align: center">
<div style="font-size: {fs}px; font-weight: 900; line-height: 1; direction: ltr">{price}</div>{s}
</div>
</div>'''

def logo(src,pos,w=250): return f'<img src="{src}" alt="SAWA mini market" style="position: absolute; {pos}; width: {w}px; height: auto">'
def dots(top,op=1,left=0,w=1080): return f'<img src="{DOTS}" alt="" aria-hidden="true" style="position: absolute; top: {top}px; left: {left}px; width: {w}px; height: {int(w*580/1080)}px; opacity: {op}">'
def wave(h,w=1080): return f'<img src="{WAVE}" alt="" aria-hidden="true" style="position: absolute; bottom: 0; left: 0; width: {w}px; height: {h}px">'
def photo(pos,w,h,rot=-3,r=44,b=10):
    return f'<img src="{SALAD}" alt="صورة المنتج" style="position: absolute; {pos}; width: {w}px; height: {h}px; object-fit: cover; border-radius: {r}px; border: {b}px solid #ffffff; box-shadow: 0 24px 50px rgba(23,48,6,0.25); transform: rotate({rot}deg)">'

files={}
# ---------- backgrounds
files['Main.dc.html']=page('خلفية خضراء – نقاط',1080,1080,root(
 dots(60)+'\n'+wave(360)+'\n'+logo(LW,'top: 44px; left: 52px')+'\n'+footer()))
files['BG-Red-Swoosh.dc.html']=page('خلفية حمراء – موجة',1080,1080,root(
 f'<img src="{SWOOSH}" alt="" aria-hidden="true" style="position: absolute; inset: 0; width: 1080px; height: 1080px">\n'
 +logo(LW,'top: 60px; left: 56px',260)+'\n'+footer(),bg='background-color: #F4F5F7'))
files['BG-Pattern.dc.html']=page('خلفية بيضاء – زخرفة',1080,1080,root(
 f'<div style="position: absolute; left: 0; right: 0; bottom: 0; height: 360px; background-color: {LIME}; clip-path: polygon(0 34%, 100% 0, 100% 100%, 0 100%)"></div>\n'
 f'<div style="position: absolute; left: -90px; top: 300px; width: 180px; height: 180px; border-radius: 50%; background-color: {RED}"></div>\n'
 f'<div style="position: absolute; right: -50px; top: 120px; width: 100px; height: 100px; border-radius: 50%; background-color: #F6B3C2"></div>\n'
 +logo(LG,'top: 48px; left: 52px',240)+'\n'+footer(txt=DARK,acc=DARK),bg='',cls='geo'))

# ---------- templates
files['Price-Spotlight.dc.html']=page('منتج وسعر',1080,1080,root(
 dots(130)+'\n'+wave(330)+'\n'+logo(LW,'top: 44px; left: 52px')+'\n'
 f'''<div style="position: absolute; top: 40px; right: 56px; width: 600px; display: flex; flex-direction: column; gap: 0; text-align: right">
<div style="font-size: 66px; font-weight: 900; line-height: 1.15; color: {DARK}">صار فيكن تطلبوا</div>
<div style="font-size: 66px; font-weight: 900; line-height: 1.15; color: #ffffff">أطيب السلطات</div>
</div>
'''+photo('top: 290px; left: 180px',720,520)+'\n'+badge('5$','right: 60px; bottom: 140px')+'\n'+footer()))

files['Discount.dc.html']=page('خصم',1080,1080,root(
 f'<div style="position: absolute; right: -180px; top: -180px; width: 560px; height: 560px; border-radius: 50%; background-color: #E8405F"></div>\n'
 +dots(420,0.22)+'\n'+logo(LW,'top: 48px; left: 52px',230)+'\n'
 f'''<div style="position: absolute; top: 150px; right: 64px; width: 480px; display: flex; flex-direction: column; align-items: flex-start; gap: 8px; color: #ffffff">
<div style="background-color: #ffffff; color: {RED}; font-size: 30px; font-weight: 800; padding: 6px 26px; border-radius: 999px">لفترة محدودة</div>
<div style="font-size: 100px; font-weight: 900; line-height: 1.05">خصم</div>
<div style="font-size: 220px; font-weight: 900; line-height: 0.9; direction: ltr">30%</div>
<div style="font-size: 40px; font-weight: 700; line-height: 1.3">على كل أنواع السلطات</div>
<div style="display: flex; align-items: center; gap: 20px; margin-top: 12px">
<div style="background-color: #ffffff; color: {RED}; font-size: 64px; font-weight: 900; padding: 0 30px; border-radius: 24px; direction: ltr">3.5$</div>
<div style="font-size: 46px; font-weight: 700; text-decoration: line-through; color: #FFD5DD; direction: ltr">5$</div>
</div>
</div>
'''+photo('top: 230px; left: 64px',470,470,rot=0,r=235,b=14)+'\n'
 '<div style="position: absolute; left: 0; right: 0; bottom: 0; height: 130px; background-color: #ffffff"></div>\n'+footer(bottom=36),
 bg=f'background-color: {RED}'))

files['New-Product.dc.html']=page('منتج جديد',1080,1080,root(
 f'<div style="position: absolute; left: 0; right: 0; bottom: 0; height: 420px; background-color: {LIME}; clip-path: polygon(0 30%, 100% 0, 100% 100%, 0 100%)"></div>\n'
 +logo(LG,'top: 48px; left: 52px',240)+'\n'
 f'''<div style="position: absolute; top: 48px; right: 60px; width: 600px; display: flex; flex-direction: column; align-items: flex-start; gap: 4px">
<div style="background-color: {RED}; color: #ffffff; font-size: 36px; font-weight: 800; padding: 6px 30px; border-radius: 999px">جديد عنا</div>
<div style="font-size: 52px; font-weight: 800; line-height: 1.3; color: {DARK}">وصل لعنا</div>
<div style="font-size: 92px; font-weight: 900; line-height: 1.05; color: {RED}">سلطة السيزر</div>
</div>
'''+photo('top: 360px; left: 140px',800,450,rot=2)+'\n'+badge('5$','left: 40px; top: 290px',240)+'\n'+footer(txt=DARK,acc=DARK),bg='',cls='geo'))

def card():
    return f'''<div style="background-color: #ffffff; border-radius: 28px; box-shadow: 0 12px 30px rgba(23,48,6,0.12); padding: 16px; display: flex; flex-direction: column; gap: 12px">
<div style="height: 210px; border: 4px dashed {LIME}; border-radius: 20px; background-color: #F3F8E6; display: flex; align-items: center; justify-content: center; color: #3F6A0A; font-size: 26px; font-weight: 700">ضع صورة المنتج</div>
<div style="display: flex; align-items: center; justify-content: space-between; gap: 12px">
<div style="font-size: 32px; font-weight: 800; color: {TXT}">اسم المنتج</div>
<div style="background-color: {RED}; color: #ffffff; font-size: 34px; font-weight: 900; padding: 0 20px; border-radius: 999px; direction: ltr">[السعر]$</div>
</div>
</div>'''
files['Weekend-Offers.dc.html']=page('عروض الويكند',1080,1080,root(
 f'<div style="position: absolute; left: 0; right: 0; top: 0; height: 330px; background-color: {LIME}; overflow: hidden">'+dots(-240,0.6)+'</div>\n'
 +logo(LW,'top: 50px; left: 52px',220)+'\n'
 f'''<div style="position: absolute; top: 30px; right: 56px; display: flex; flex-direction: column; align-items: flex-start; gap: 6px">
<div style="font-size: 92px; font-weight: 900; line-height: 1.15; color: {DARK}">عروض الويكند</div>
<div style="background-color: #ffffff; color: {RED}; font-size: 32px; font-weight: 800; padding: 4px 26px; border-radius: 999px">من الجمعة للأحد</div>
</div>
<div style="position: absolute; top: 250px; left: 56px; right: 56px; display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 28px">
'''+'\n'.join(card() for _ in range(4))+'\n</div>\n'+footer(),bg='',cls='geo'))

files['Event-Occasion.dc.html']=page('مناسبة أو حدث',1080,1080,root(
 f'<div style="position: absolute; left: 190px; top: -260px; width: 700px; height: 700px; border-radius: 50%; background-color: {LIME}"></div>\n'
 f'<div style="position: absolute; left: -60px; top: 640px; width: 160px; height: 160px; border-radius: 50%; background-color: {RED}"></div>\n'
 f'<div style="position: absolute; right: -40px; top: 520px; width: 110px; height: 110px; border-radius: 50%; background-color: #F6B3C2"></div>\n'
 +logo(LW,'top: 260px; left: 390px',300)+'\n'
 f'''<div style="position: absolute; top: 500px; left: 80px; right: 80px; display: flex; flex-direction: column; align-items: center; gap: 10px; text-align: center">
<div style="font-size: 36px; font-weight: 700; color: #3F6A0A">بمناسبة [اسم المناسبة]</div>
<div style="font-size: 100px; font-weight: 900; line-height: 1.15; color: {RED}">كل عيد وإنتو بخير</div>
<div style="font-size: 38px; font-weight: 600; color: {TXT}">من كل عيلة SAWA</div>
<div style="display: flex; gap: 20px; margin-top: 18px">
<div style="display: flex; align-items: center; gap: 10px; background-color: #F3F8E6; border: 3px solid {LIME}; border-radius: 999px; padding: 6px 26px; font-size: 32px; font-weight: 800; color: {DARK}">{cal()}<span>[التاريخ]</span></div>
<div style="display: flex; align-items: center; gap: 10px; background-color: #F3F8E6; border: 3px solid {LIME}; border-radius: 999px; padding: 6px 26px; font-size: 32px; font-weight: 800; color: {DARK}">{clock()}<span>[الوقت]</span></div>
</div>
</div>
'''+footer(),bg='',cls='geo'))

files['Announcement.dc.html']=page('إعلان',1080,1080,root(
 f'<img src="{SWOOSH}" alt="" aria-hidden="true" style="position: absolute; inset: 0; width: 1080px; height: 1080px">\n'
 f'''<div style="position: absolute; top: 70px; left: 50px; width: 400px; color: #ffffff; text-align: right">
<div style="font-size: 50px; font-weight: 900; line-height: 1.25">الجودة والتوفير</div>
<div style="font-size: 50px; font-weight: 900; line-height: 1.25">اجتمعوا في SAWA!</div>
</div>
<div style="position: absolute; top: 300px; right: 60px; width: 600px; display: flex; flex-direction: column; align-items: flex-start; gap: 4px">
<div style="font-size: 124px; font-weight: 900; line-height: 1.1; color: #111111">فرصة عمل</div>
<div style="font-size: 72px; font-weight: 800; line-height: 1.2; color: {RED}">في ميني ماركت</div>
<img src="{LG}" alt="SAWA mini market" style="width: 560px; height: auto; margin-top: 8px">
</div>
<div style="position: absolute; top: 800px; right: 60px; font-size: 34px; font-weight: 600; color: {TXT}">للاستعلام زورونا أو تواصلوا على الرقم التالي:</div>
'''+footer(),bg='background-color: #F4F5F7'))

files['Story-Offer.dc.html']=page('ستوري عرض',1080,1920,root(
 dots(300)+'\n'+wave(560)+'\n'+logo(LW,'top: 80px; left: 60px',280)+'\n'
 f'''<div style="position: absolute; top: 110px; right: 70px; width: 620px; display: flex; flex-direction: column; align-items: flex-start; gap: 6px">
<div style="background-color: #ffffff; color: {RED}; font-size: 40px; font-weight: 800; padding: 6px 32px; border-radius: 999px">عرض اليوم</div>
<div style="font-size: 112px; font-weight: 900; line-height: 1.1; color: {DARK}">سلطة السيزر</div>
<div style="font-size: 46px; font-weight: 700; color: #ffffff">طازة كل يوم</div>
</div>
'''+photo('top: 640px; left: 110px',860,680)+'\n'+badge('5$','right: 50px; top: 1180px',340)+'\n'
 f'''<div style="position: absolute; left: 110px; right: 110px; bottom: 300px; display: flex; align-items: center; justify-content: center; gap: 18px; background-color: {RED}; color: #ffffff; border-radius: 999px; padding: 26px 30px; font-size: 50px; font-weight: 900">
<span>اطلب عالواتساب</span>{chat('#ffffff',54)}<span style="direction: ltr">81 982379</span>
</div>
<div style="position: absolute; left: 0; right: 0; bottom: 200px; display: flex; align-items: center; justify-content: center; gap: 10px; font-size: 34px; font-weight: 700; color: {TXT}">{pin()}<span>حومين الفوقا – طريق عام عربصاليم</span></div>
''',h=1920))

for k,v in files.items(): open(out+k,'w').write(v)

now=datetime.datetime.utcnow().strftime('%Y-%m-%dT%H:%M:%SZ')
B=lambda x,y,t,h=1080:{'x':x,'y':y,'w':1080,'h':h,'title':t}
boards={
 'Main.dc.html':B(0,0,'خلفية 1 · أخضر ونقاط'),
 'BG-Red-Swoosh.dc.html':B(1160,0,'خلفية 2 · موجة حمراء'),
 'BG-Pattern.dc.html':B(2320,0,'خلفية 3 · زخرفة بيضاء'),
 'Price-Spotlight.dc.html':B(0,1480,'منتج وسعر'),
 'Discount.dc.html':B(1160,1480,'خصم / تخفيض'),
 'New-Product.dc.html':B(2320,1480,'منتج جديد'),
 'Story-Offer.dc.html':B(3480,1480,'ستوري · عرض',1920),
 'Weekend-Offers.dc.html':B(0,2960,'عروض متعددة (ويكند / بروموشن)'),
 'Event-Occasion.dc.html':B(1160,2960,'مناسبة / حدث'),
 'Announcement.dc.html':B(2320,2960,'إعلان (توظيف / خبر)'),
}
canvas={'v':3,'createdOnFiles':{'v':1,'at':now},'title':'SAWA Mini Market — Post Templates','launch':{'view':'canvas'},'pages':[],
 'boards':boards,'order':list(boards.keys()),
 'notes':{
  'bgTitle':{'x':0,'y':-300,'text':'Background layouts — خلفيات فارغة','kind':'title1','maxW':3400},
  'tplTitle':{'x':0,'y':1180,'text':'Post templates — قوالب المنشورات','kind':'title1','maxW':4560},
  'howto':{'x':3480,'y':0,'w':620,'text':'How to use: duplicate a template, double-click the photo to replace it with yours, double-click any text to retype it (prices, product names, dates), then export as PNG. Every post keeps the same logo, footer, phone and location so the feed stays consistent.','size':'m','fill':'green'}
 },'designSystems':[]}
open(out+'canvas.json','w').write(json.dumps(canvas,ensure_ascii=False,indent=1))
print(list(files))
