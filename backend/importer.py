import datetime as dt
import zipfile
from xml.etree import ElementTree as ET

def day(value):
    return str(dt.date(1899,12,30)+dt.timedelta(days=int(float(value))))

def read(path):
    sheets=[]
    with zipfile.ZipFile(path) as book:
        strings=[''.join(x.itertext()) for x in ET.fromstring(book.read('xl/sharedStrings.xml'))]
        for i,s in enumerate(ET.fromstring(book.read('xl/workbook.xml')).findall('.//{*}sheet'),1):
            rows={}
            for cell in ET.fromstring(book.read(f'xl/worksheets/sheet{i}.xml')).findall('.//{*}c'):
                v=cell.findtext('{*}v')
                if not v: continue
                ref=cell.get('r')
                col=ref.rstrip('0123456789')
                n=int(ref[len(col):])
                if cell.get('t')=='s': v=strings[int(v)]
                elif cell.get('t','n')=='n':
                    f=float(v)
                    if 45000<f<47000 and (col=='N' or i==5 or (i>=7 and col=='B')): v=day(f)
                    elif i==5 and 0<f<1: v='%02d:%02d'%divmod(round(f*1440),60)
                    else: v=int(f) if f.is_integer() else f
                rows.setdefault(n,{})[col]=v
            sheets.append(dict(name=s.get('name'),rows=rows,images={4:[2,7],6:[1,3,4,5,6]}.get(i,[])))
    return sheets

def initial(sheets):
    wedding=sheets[0]['rows'][8]['N']
    yield 'event',dict(date=wedding,title='우리 결혼식',category='본식',memo=sheets[0]['rows'][2]['C'])
    for i,s in enumerate(sheets,1):
        for n,r in s['rows'].items():
            if i==3 and n>1 and 'A' in r:
                yield 'task',dict(title=r['A'],memo=' · '.join(str(r[c]) for c in 'BC' if c in r),done=r.get('E')=='👌')
            if i==5 and 6<=n<=17:
                yield 'event',dict(date=r['A'],title=r['B'],category='신혼여행',memo=' · '.join(r[c] for c in 'CEG'))
            if i<=2 and n>1:
                if 'B' in r: title=r['B']
                if '합' in str(r.get('A','')): continue
                if isinstance(r.get('E'),int) and r['E']>0:
                    cat=('가전' if n<12 else '가구' if n<24 else '이사') if i==2 else ('신혼여행' if n>=40 else next((c for c in ['웨딩홀','드레스','예복','스드메','스튜디오','웨딩밴드'] if c in title),'스튜디오' if n==18 else '기타'))
                    yield 'expense',dict(title=title,category=cat,amount=r['E'],person='원본',memo=' · '.join(str(r[c]) for c in 'CHJ' if c in r))
                if n==9 and i==1:
                    yield 'event',dict(date=str(dt.date.fromisoformat(wedding)-dt.timedelta(days=30)),title='스드메 잔금',category='결제',memo='예식 30일 전')
                if isinstance(r.get('G'),str) and r['G'][:2] in ('26','27'):
                    yield 'event',dict(date='20'+r['G'][:8].replace('.','-'),title=title+' 정산',category='결제',memo=r['G'])
            if i>=7 and n>2 and n<34 and isinstance(r.get('C'),int):
                yield 'expense',dict(title=r.get('D','청첩장 모임'),category='청모',person='신랑' if i==7 else '신부',amount=r['C'],memo=str(r.get('B',''))+' '+r.get('E',''))

def meetings(sheets):
    # Same-day stops in the two original expense sheets share one calendar entry.
    for index,person,pairs in [(6,'신랑',{4:5}), (7,'신부',{4:5,6:7})]:
        rows=sheets[index]['rows']
        consumed=set()
        for n,row in rows.items():
            if n<=2 or n in consumed or not row.get('D'):
                continue
            stops=[row]
            other=rows.get(pairs.get(n))
            if other and row.get('B') and row['B']==other.get('B'):
                stops.append(other)
                consumed.add(pairs[n])
            title=row['D']
            if len(stops)>1:
                title=title.split(' 1차')[0]
                memo='\n'.join(' · '.join(r[k] for k in 'DE' if k in r) for r in stops)
            else:
                memo=row.get('E','')
            yield dict(category='청모',title=title,date=row.get('B',''),person=person,memo=memo)
