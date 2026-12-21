# ジャンル別の定番料理（data/genre-dishes.json）を作るスクリプト: python3 scripts/build-genre-dishes.py .
import json,sys
root=sys.argv[1]
foods={f['id']:f for f in json.load(open(root+'/data/foods.json',encoding='utf-8'))['foods']}
B,L,D=['breakfast'],['lunch'],['dinner']
items=[]
def dish(id,name,genre,role,meals,ing,sea=(),aliases=()):
    for fid,_ in list(ing)+list(sea): assert fid in foods,(id,fid)
    g=[genre] if isinstance(genre,str) else genre
    items.append({'id':'genre:'+id,'name':name,'aliases':list(aliases),'category':g[0],'genres':g,'role':role,'meals':meals,'servings':1,
      'ingredients':[{'foodId':a,'grams':b} for a,b in ing],**({'seasonings':[{'foodId':a,'grams':b} for a,b in sea]} if sea else {})})
J,W,C,I,F='和食','洋食','中華','イタリアン','フレンチ'
SALT='17012'; SOY='17007'; MIRIN='16025'; SUGAR='03003'; OIL='14006'; OLIVE='14001'; BUTTER='14017'; DASHI='17021'; MISO='17045'
# 主食
dish('rice','ごはん',[J,W,C],'staple',B+L+D,[('01088',150)])
dish('brown-rice','玄米ごはん',[J],'staple',L+D,[('01085',150)])
dish('toast','トースト（バター）',[W],'staple',B,[('01026',60)],[(BUTTER,5)],['トースト','パン'])
dish('roll','ロールパン 2個',[W,F],'staple',B+L+D,[('01034',60)])
dish('baguette','フランスパン',[I,F],'staple',B+L+D,[('01031',60)],(),['バゲット'])
dish('croissant','クロワッサン',[F],'staple',B,[('01209',45)])
dish('congee','中華がゆ',[C],'staple',B,[('01093',250)],[('17093',1.5)],['おかゆ','お粥'])
# 和食
dish('salmon','焼き鮭',J,'main',B+L+D,[('10136',70)],(),['鮭','塩鮭','焼き魚'])
dish('natto','納豆',J,'main',B,[('04046',45)],[(SOY,4)])
dish('dashimaki','だし巻き卵',J,'main',B,[('12019',70)],(),['卵焼き','たまご焼き'])
dish('saba','さばの塩焼き',J,'main',L+D,[('10156',80)],[(SALT,0.6)],['さば','焼き魚'])
dish('buri','ぶりの照り焼き',J,'main',D,[('10242',80)],[(SOY,8),(MIRIN,8),(SUGAR,2)],['ぶり照り'])
dish('teriyaki-chicken','鶏の照り焼き',J,'main',L+D,[('11221',100)],[(SOY,9),(MIRIN,9),(SUGAR,2),(OIL,3)],['照り焼きチキン'])
dish('shogayaki','豚のしょうが焼き',J,'main',L+D,[('11123',90),('06153',30),('06061',40)],[(SOY,9),(MIRIN,6),('06103',3),(OIL,4)],['生姜焼き'])
dish('nikujaga','肉じゃが',J,'main',D,[('18036',250)])
dish('oyakodon','親子丼',J,'onedish',L,[('01088',250),('18030',170)])
dish('gyudon','牛丼',J,'onedish',L,[('01088',250),('18031',120)])
dish('udon','かけうどん（ねぎ・わかめ）',J,'onedish',L,[('01039',230),('06226',10),('09041',10)],[(DASHI,300),(SOY,15),(MIRIN,10)],['うどん'])
dish('soba','ざるそば',J,'onedish',L,[('01128',200),('06226',5),('09004',1)],[(DASHI,60),(SOY,15),(MIRIN,10)],['そば'])
dish('ohitashi','ほうれん草のおひたし',J,'side',B+L+D,[('06268',70)],[(SOY,4),(DASHI,5)])
dish('hiyayakko','冷ややっこ',J,'side',L+D,[('04033',100),('06226',3)],[(SOY,4)],['豆腐'])
dish('shiraae','青菜の白和え',J,'side',L+D,[('18024',80)])
dish('kinpira','きんぴらごぼう',J,'side',L+D,[('18033',60)])
dish('hijiki','ひじきの煮物',J,'side',B+L+D,[('18037',60)])
dish('kiriboshi','切り干し大根の煮物',J,'side',L+D,[('18032',60)])
dish('miso-soup','みそ汁（豆腐・わかめ）',J,'soup',B+L+D,[('04033',30),('09041',10),('06226',3)],[(DASHI,150),(MISO,12)],['みそ汁','味噌汁'])
dish('tonjiru','豚汁',J,'soup',L+D,[('18028',200)])
# 洋食
dish('bacon-egg','ベーコンエッグ',W,'main',B,[('12021',50),('11183',15)],(),['目玉焼き'])
dish('ham-salad','ハムとゆで卵のサラダ',W,'main',B+L,[('11176',20),('12005',50),('06312',30),('06182',50)],[('17040',10)])
dish('hamburg','ハンバーグ',W,'main',L+D,[('18050',150),('06264',40)],[('17036',10),('17001',8)])
dish('chicken-saute','チキンソテー',W,'main',L+D,[('11221',120),('06264',40)],[(OLIVE,4),(SALT,0.8)])
dish('ebifry','えびフライ',W,'main',D,[('18020',90),('06061',30)],[('17042',10)],['エビフライ'])
dish('croquette','ポテトコロッケ',W,'main',L+D,[('18018',100),('06061',30)],[('17002',10)],['コロッケ'])
dish('curry','ビーフカレー',W,'onedish',L+D,[('01088',250),('18001',200)],(),['カレー','カレーライス'])
dish('omurice','オムライス',W,'onedish',L+D,[('01088',200),('12004',100),('11221',30),('06153',30)],[('17036',35),(OIL,6),(BUTTER,5)])
dish('pilaf','えびピラフ',W,'onedish',L,[('18014',300)],(),['ピラフ'])
dish('green-salad','グリーンサラダ',[W,I,F],'side',B+L+D,[('06312',40),('06182',50),('06065',30)],[('17040',10)],['サラダ'])
dish('potato-salad','ポテトサラダ',W,'side',L+D,[('02063',70),('06065',15),('06214',10)],[('17042',12)])
dish('broccoli-salad','ブロッコリーとゆで卵のサラダ',W,'side',L+D,[('06264',60),('12005',25)],[('17042',8)])
dish('corn-soup','コーンスープ',W,'soup',B+L+D,[('18005',150)],(),['コーンポタージュ'])
dish('yogurt-banana','ヨーグルト＆バナナ',[W,I,F],'side',B,[('13025',100),('07107',50)])
# 中華
dish('mapo','麻婆豆腐',C,'main',L+D,[('18049',200)])
dish('subuta','酢豚',C,'main',D,[('18047',250)])
dish('happosai','八宝菜',C,'main',L+D,[('18048',250)])
dish('gyoza','焼きぎょうざ（6個）',C,'main',L+D,[('18002',120)],[(SOY,3),('17015',3)],['餃子','ぎょうざ'])
dish('shumai','しゅうまい（4個）',C,'main',L+D,[('18012',100)],[(SOY,3)],['焼売'])
dish('hoikoro','回鍋肉',C,'main',L+D,[('11123',80),('06061',100),('06245',20)],[('17106',12),(OIL,6)],['ホイコーロー'])
dish('chinjao','青椒肉絲',C,'main',D,[('11123',70),('06245',60)],[(SOY,6),('16001',5),('02034',3),(OIL,6)],['チンジャオロース'])
dish('boiled-egg-c','ゆで卵',[C,J],'main',B,[('12005',50)])
dish('nikuman','肉まん',C,'onedish',B,[('15035',100)])
dish('fried-rice','チャーハン',C,'onedish',L,[('18057',300)],(),['炒飯'])
dish('ramen','しょうゆラーメン',C,'onedish',L,[('01048',200),('11176',20),('06226',10),('06268',20)],[('17024',300),(SOY,25)],['ラーメン'])
dish('namul','もやしのナムル',C,'side',L+D,[('18039',70)])
dish('chingensai','青菜のにんにく炒め',C,'side',B+L+D,[('06160',100)],[('14002',4),('17093',1),('06223',2)],['チンゲン菜炒め'])
dish('egg-soup','中華たまごスープ',C,'soup',B+L+D,[('12004',25),('06226',5)],[('17024',180),('02034',2)],['かき玉スープ'])
dish('wakame-soup','わかめスープ',C,'soup',L+D,[('09041',10),('05018',1)],[('17024',180),('14002',2)])
# イタリアン
dish('frittata','フリッタータ（イタリア風オムレツ）',I,'main',B,[('12004',100),('02063',40),('06153',20)],[(OLIVE,5),(SALT,0.5)],['オムレツ'])
dish('caprese','カプレーゼ',I,'side',B+L+D,[('06182',80),('13056',50)],[(OLIVE,5)])
dish('meat-sauce','ミートソーススパゲッティ',I,'onedish',L+D,[('01064',250),('13038',3)],[('17033',150)],['ミートソース','スパゲッティ','パスタ'])
dish('carbonara','カルボナーラ',I,'onedish',L+D,[('01064',250),('11183',30),('12004',50),('13014',30),('13038',10)],(),['パスタ'])
dish('peperoncino','ペペロンチーノ',I,'onedish',L,[('01064',250),('06223',5)],[(OLIVE,15),(SALT,1)],['パスタ'])
dish('vongole','ボンゴレ・ビアンコ',I,'onedish',L+D,[('01064',250),('10281',80),('06223',5)],[(OLIVE,12),('16010',15)],['ボンゴレ','パスタ'])
dish('margherita','マルゲリータ（ピザ）',I,'onedish',L+D,[('01076',120),('06184',60),('13056',60)],[(OLIVE,5)],['ピザ'])
dish('risotto','きのこのリゾット',I,'onedish',L+D,[('01088',200),('08016',40),('13038',8)],[(BUTTER,8),('17027',2)],['リゾット'])
dish('tomato-chicken','鶏肉のトマト煮',I,'main',D,[('11221',120),('06184',120),('06153',40)],[(OLIVE,6),('06223',3),(SALT,0.8)])
dish('acqua-pazza','白身魚のアクアパッツァ',I,'main',D,[('10205',100),('10281',40),('06183',50)],[(OLIVE,8),('16010',20),(SALT,0.6)])
dish('minestrone','ミネストローネ',I,'soup',L+D,[('06184',60),('06153',30),('06214',20),('06061',30),('02063',30),('11183',10)],[('17027',2),(OLIVE,4)])
# フレンチ
dish('omelette','プレーンオムレツ',F,'main',B,[('12004',100),('13003',15)],[(BUTTER,6),(SALT,0.5)],['オムレツ'])
dish('quiche','ほうれん草とベーコンのキッシュ',F,'main',B+L,[('15079',40),('12004',50),('13014',30),('11183',20),('06267',30)],(),['キッシュ'])
dish('cream-stew','鶏肉のクリーム煮（フリカッセ）',F,'main',D,[('11221',120),('13014',40),('13003',50),('06153',40),('08031',30)],[(BUTTER,8),(SALT,0.8)],['クリーム煮'])
dish('meuniere','白身魚のムニエル',F,'main',D,[('10205',100),('01015',5),('06264',40)],[(BUTTER,8),(SALT,0.6)],['ムニエル'])
dish('pot-au-feu','ポトフ',F,'main',D,[('11186',40),('02063',80),('06214',40),('06061',80),('06153',50)],[('17027',3)])
dish('beef-stew','ビーフシチュー',[F,W],'main',D,[('18011',250)])
dish('gratin','えびグラタン',[F,W],'main',L+D,[('18003',250)],(),['グラタン'])
dish('carottes-rapees','キャロットラペ',F,'side',L+D,[('06214',70)],[(OLIVE,5),('17015',5),(SALT,0.3)])
dish('potage','かぼちゃのポタージュ',F,'soup',B+L+D,[('18042',150)],(),['ポタージュ'])
dish('consomme','野菜のコンソメスープ',[F,W],'soup',L+D,[('06153',20),('06214',10),('06061',20)],[('17027',2)],['コンソメスープ'])
out={'note':'料理ジャンル別の定番料理。日本食品標準成分表（八訂）増補2023年の食品と調理済み食品を組み合わせた推計値で、1人前の量はアプリ作者が設定した目安です。','genres':[J,W,C,I,F],'items':items}
open(root+'/data/genre-dishes.json','w',encoding='utf-8').write(json.dumps(out,ensure_ascii=False,indent=1)+'\n')
# 確認用
K=['energy','protein','fat','carbs','fiber','salt']
for it in items:
    v=[0]*13
    for p in it['ingredients']+it.get('seasonings',[]):
        fv=foods[p['foodId']]['v']
        for k in range(13): v[k]+=(fv[k] or 0)*p['grams']/100
    print(f"{it['name']:<24}{it['role']:<8}{round(v[0]):>5}kcal P{v[1]:.0f} 塩{v[5]:.1f}")
