import base64, hashlib, io, json, os, re, sqlite3, tempfile, uuid, zipfile
from contextlib import closing
from html.parser import HTMLParser
from datetime import datetime
from pathlib import Path
from PIL import Image

APP = Path(__file__).resolve().parent
SEED = json.loads((APP/'dist/seed.json').read_bytes())
KINDS = ('posts','moments','projects','gallery','links','friends')
SINGLE = ('profile','config','wallpaper','resume')
MEDIA = '/api/assets/'
LIMIT = 512 * 1024**2
SCHEMA = """
PRAGMA user_version=2;
CREATE TABLE meta(site TEXT PRIMARY KEY, seq INTEGER, source TEXT);
CREATE TABLE records(kind TEXT, id TEXT, body TEXT NOT NULL, rev INTEGER NOT NULL,
  deleted TEXT, asset TEXT, PRIMARY KEY(kind,id));
CREATE INDEX images ON records(asset);
"""

class Conflict(ValueError):
    pass

def check(ok, message='数据格式错误'):
    if not ok:
        raise ValueError(message)

def uid():
    return uuid.uuid4().hex

def now():
    return datetime.now().isoformat(timespec='seconds')

def sha(data):
    return hashlib.sha256(data).hexdigest()

WALLPAPER = APP/'public/wallpaper.png'
DEFAULT_ASSET = sha(WALLPAPER.read_bytes())

def connect(root, create=False):
    path = root/'data/blog.db'
    check(create or path.is_file(), '数据库缺失，请选择原目录或在新目录恢复备份')
    db = sqlite3.connect(path)
    db.row_factory = sqlite3.Row
    db.execute('PRAGMA trusted_schema=OFF')
    db.execute('PRAGMA foreign_keys=ON')
    return db

def config(value):
    check(value['version']==1, '不支持的外观版本')
    def validate(items, defaults):
        for k,v in items.items():
            check(k in defaults, '未知外观参数 '+k)
            default = defaults[k]
            if isinstance(default, bool):
                ok = type(v) is bool
            elif isinstance(default, str):
                ok = v in ('light','dark','system') if k=='mode' else re.fullmatch('#[a-fA-F0-9]{6}',v)
            else:
                low,high = SEED['fields'][k][1:3]
                ok = type(v) in (int,float) and low<=v<=high
            check(ok, '无效外观参数 '+k)
    validate(value['settings'], SEED['config']['settings'])
    for target, style in value['overrides'].items():
        check(target in SEED['targets'], '未知组件 '+target)
        validate(style, SEED['base'])

def validate(kind,key,v):
    check(re.fullmatch(r'[a-zA-Z0-9_-]{1,160}',key), '无效编号')
    if kind in SINGLE:
        check(key=='main')
    if kind in KINDS:
        check(v['id']==key)
    if kind=='posts':
        check(all(isinstance(v[k],str) for k in ('title','category','excerpt','date')))
        check(v['title'].strip() and isinstance(v['tags'],list) and all(isinstance(t,str) for t in v['tags']))
        check(type(v['minutes']) in (int,float) and type(v.get('order',0)) in (int,float))
        check(isinstance(v.get('series',''),str) and isinstance(v['sections'],list) and v['sections'])
        for s in v['sections']:
            check(s['type'] in ('heading','quote','paragraph','code') and
                  isinstance(s['text'],str) and isinstance(s.get('language',''),str),'正文段落错误')
    elif kind=='config':
        config(v)
    elif kind=='drafts':
        check(isinstance(v['form'],dict) and all(isinstance(x,str) for x in v['form'].values()))
        check(isinstance(v['base'],int) and isinstance(v['post'],str))
        check(v.get('id',key)==key and isinstance(v.get('time',''),str))
    elif kind=='resume':
        check(isinstance(v['search'],str) and isinstance(v['query'],str) and isinstance(v['draft'],str))
        check(all(type(v[k]) in (int,float) for k in ('y','index','offset','ratio')))
    elif kind=='wallpaper':
        check(v['image'] is None or isinstance(v['image'],str))
    else:
        check(kind in KINDS or kind=='profile')
        check(all(isinstance(x,str) for x in v.values()))
        if kind not in ('gallery','moments'):
            check(v['name'].strip())
        if kind=='moments':
            check(v['text'].strip())
        if kind=='gallery':
            check(v.get('image'),'照片缺失')
        if v.get('url') or kind in ('friends','links'):
            check(re.match(r'https?://[^/\s]+',v['url'],re.I),'网址格式错误')

def image_type(data):
    check(len(data)<=32*1024**2,'图片超过 32 MB')
    with Image.open(io.BytesIO(data),formats=['PNG','JPEG','WEBP']) as im:
        check(im.width*im.height<=24000000,'图片超过 2400 万像素')
        im.load()
        return Image.MIME[im.format]

def store(root,db,kind,key,v,rev,legacy=False):
    validate(kind,key,v)
    asset = None
    if kind=='wallpaper' and not v.get('image'):
        asset = DEFAULT_ASSET
        path = root/'uploads'/asset
        if not path.exists():
            tmp = root/'staging'/uid()
            tmp.write_bytes(WALLPAPER.read_bytes())
            tmp.replace(path)
        v = {'image': MEDIA+asset}
    elif kind in (*KINDS[1:],'profile','wallpaper') and v.get('image'):
        src = v['image']
        if src.startswith(MEDIA) and not legacy:
            asset = src[len(MEDIA):]
            check(re.fullmatch('[a-f0-9]{64}',asset) and (root/'uploads'/asset).is_file(),'图片不存在')
        else:
            check(re.match('data:image/(png|jpeg|webp);base64,',src),'需要内嵌图片')
            data = base64.b64decode(src.split(',',1)[1], validate=True)
            image_type(data)
            asset = sha(data)
            path = root/'uploads'/asset
            if not path.exists():
                tmp = root/'staging'/uid()
                tmp.write_bytes(data)
                tmp.replace(path)
            v = dict(v,image=MEDIA+asset)
    db.execute('INSERT INTO records VALUES(?,?,?,?,NULL,?) ON CONFLICT(kind,id) DO UPDATE SET body=excluded.body,rev=excluded.rev,asset=excluded.asset',
               (kind,key,json.dumps(v,ensure_ascii=False,allow_nan=False),rev,asset))
    return v

def initialize(root, html=None):
    sample = {p['id']:p for p in SEED['posts']}
    site,look = SEED['site'],SEED['config']
    posts = list(sample.values())
    source = ''
    if html is not None:
        source = sha(html)
        text = html.decode('utf-8-sig')
        class Extract(HTMLParser):
            current = None
            def handle_starttag(self,tag,attrs):
                if tag=='script':
                    self.current = dict(attrs).get('id')
            def handle_data(self,data):
                if self.current in ('blog-articles','site-data'):
                    check(self.current not in blocks,'网页包含重复数据块')
                    blocks[self.current] = json.loads(data)
            def handle_endtag(self,tag):
                if tag=='script':
                    self.current = None
        blocks = {}
        parser = Extract()
        parser.feed(text)
        parser.close()
        custom = blocks.get('blog-articles')
        check(isinstance(custom,list),'没有找到余白文章数据')
        snap = blocks.get('site-data',{})
        site,look = snap.get('site',site),snap.get('config',look)
        omitted = set(snap.get('omitted',[]))
        by_id = {p['id']:p for p in custom}
        posts = list(by_id.values())+[p for k,p in sample.items() if k not in omitted and k not in by_id]
    for name in ('data','uploads','staging'):
        (root/name).mkdir(parents=True)
    with closing(connect(root,True)) as db, db:
        db.executescript(SCHEMA)
        db.execute('INSERT INTO meta VALUES(?,1,?)',(uid(),source))
        for kind in KINDS:
            for v in reversed(posts if kind=='posts' else site[kind]):
                try:
                    store(root,db,kind,v['id'],v,1,True)
                except Exception as e:
                    raise ValueError(f"{kind} / {v.get('name') or v.get('id')} · {e}") from e
        for kind,v in [('profile',site['profile']),('config',look),('wallpaper',{'image':site.get('wallpaper')})]:
            store(root,db,kind,'main',v,1,True)

def state(db):
    result = {k:[] for k in (*KINDS,'drafts','trash')}
    result['versions'] = {}
    for row in db.execute('SELECT * FROM records ORDER BY rowid DESC'):
        kind,key,body,rev,deleted,_ = row
        v = json.loads(body)
        result['versions'][kind+'/'+key] = rev
        if deleted:
            result['trash'].append(dict(kind=kind,id=key,rev=rev,deleted=deleted,
                title=v.get('title') or v.get('name') or v.get('text','')[:50] or '未命名照片'))
        elif kind in SINGLE:
            result[kind] = v
        else:
            result[kind].append(v)
    result['site'] = {k:result.pop(k) for k in (*KINDS[1:],'profile')}
    image = result.pop('wallpaper')['image']
    result['site']['wallpaper'] = None if image==MEDIA+DEFAULT_ASSET else image
    return result

def change(root,db,ops):
    output = {}
    for op in ops:
        kind,key = op['key'].split('/')
        row = db.execute('SELECT rev,deleted FROM records WHERE kind=? AND id=?',(kind,key)).fetchone()
        rev,deleted = row or (0,None)
        if kind!='resume' and rev!=op['rev']:
            raise Conflict('内容已移入回收站，请先还原' if deleted else '版本冲突，请保留输入并在另一窗口核对最新内容')
        action = op.get('action','save')
        if action in ('restore','delete'):
            check(kind in KINDS and row and bool(deleted)==(action=='restore'))
            db.execute('UPDATE records SET deleted=?,rev=rev+1 WHERE kind=? AND id=?',
                       (None if deleted else now(),kind,key))
        elif action=='discard':
            check(kind=='drafts' and row)
            db.execute('DELETE FROM records WHERE kind=? AND id=?',(kind,key))
        else:
            check(not deleted,'请先从回收站还原')
            v = op['value']
            if kind=='drafts':
                v.update(id=key,time=now())
            output[op['key']] = store(root,db,kind,key,v,rev+1)
    db.execute('UPDATE meta SET seq=seq+1')
    return output

def cleanup(root,db):
    used = {r[0] for r in db.execute('SELECT DISTINCT asset FROM records WHERE asset IS NOT NULL')}
    for f in (root/'uploads').iterdir():
        if re.fullmatch('[a-f0-9]{64}',f.name) and f.name not in used:
            f.unlink(missing_ok=True)

def inspect_site(root):
    with closing(connect(root)) as db:
        check(db.execute('PRAGMA user_version').fetchone()[0]==2,'数据库版本不兼容')
        check(db.execute('PRAGMA integrity_check').fetchall()[0][0]=='ok' and
              not db.execute('PRAGMA foreign_key_check').fetchall(),'数据库损坏')
        with closing(sqlite3.connect(':memory:')) as template:
            template.executescript(SCHEMA)
            query = 'SELECT name,sql FROM sqlite_master ORDER BY name'
            check([tuple(x) for x in db.execute(query)]==template.execute(query).fetchall(),'数据库结构不匹配')
        site,seq,source = db.execute('SELECT * FROM meta').fetchone()
        counts = dict.fromkeys((*KINDS,'drafts','trash'),0)
        assets = set()
        for kind,key,body,rev,deleted,asset in db.execute('SELECT * FROM records'):
            v = json.loads(body)
            validate(kind,key,v)
            if kind not in SINGLE:
                counts['trash' if deleted else kind]+=1
            if asset or v.get('image'):
                check(asset and re.fullmatch('[a-f0-9]{64}',asset) and v['image']==MEDIA+asset)
                assets.add(asset)
        check('config' in state(db) and db.execute('SELECT count(*) FROM meta').fetchone()[0]==1)
        for asset in assets:
            data = (root/'uploads'/asset).read_bytes()
            check(sha(data)==asset,'资源校验失败 '+asset)
            if asset!=DEFAULT_ASSET:
                image_type(data)
        return dict(format=2,version=2,site=site,seq=seq,counts=counts,source=source),assets

def digest(data):
    return dict(size=len(data),sha256=sha(data))

def restore(package,root):
    for name in ('data','uploads','staging'):
        (root/name).mkdir(parents=True)
    with zipfile.ZipFile(package) as z:
        names = set(z.namelist())
        check(len(names)==len(z.infolist()) and sum(i.file_size for i in z.infolist())<=LIMIT,'重复路径或解压超过 512 MB')
        check(all(re.fullmatch(r'manifest\.json|data/blog\.db|uploads/[0-9a-f]{64}',n) for n in names),'非法路径')
        m = json.loads(z.read('manifest.json'))
        check(m['format']==2 and names==set(m['files'])|{'manifest.json'},'清单不匹配')
        for name in names-{'manifest.json'}:
            data = z.read(name)
            check(digest(data)==m['files'][name],'校验失败 '+name)
            (root/name).write_bytes(data)
    meta,assets = inspect_site(root)
    check(all(m[k]==v for k,v in meta.items()) and names=={'manifest.json','data/blog.db'}|{'uploads/'+a for a in assets},'快照不完整')
    return m

def backup(root,dest,label):
    filename = '余白博客_'+datetime.now().strftime('%Y%m%d_%H%M%S_')+label+'_'+uid()+'.zip'
    path = dest/filename
    with tempfile.TemporaryDirectory(dir=root/'staging') as tmp:
        snap = Path(tmp)/'blog.db'
        with closing(connect(root)) as db, closing(sqlite3.connect(snap)) as target:
            db.backup(target)
        meta,assets = inspect_site(root)
        meta.update(time=now(),kind=label,files={})
        with tempfile.NamedTemporaryFile(dir=dest,delete=False,suffix='.part') as f:
            partial = Path(f.name)
        try:
            with zipfile.ZipFile(partial,'w',zipfile.ZIP_DEFLATED) as z:
                for name in ['data/blog.db']+['uploads/'+a for a in assets]:
                    data = (snap if name=='data/blog.db' else root/name).read_bytes()
                    meta['files'][name] = digest(data)
                    z.writestr(name,data,compress_type=zipfile.ZIP_STORED if name.startswith('uploads/') else zipfile.ZIP_DEFLATED)
                z.writestr('manifest.json',json.dumps(meta))
            restore(partial,Path(tmp)/'verify')
            if os.name=='nt':
                partial.rename(path)
            else:
                os.link(partial,path)
        finally:
            partial.unlink(missing_ok=True)
    return str(path)
