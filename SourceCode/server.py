import argparse, os, secrets, shutil, ctypes, threading, time, urllib.request, webbrowser
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from storage import *

lock = threading.RLock()
clients = set()
last_close = None
session = uid()
activity = 0
candidate = None
failure = ''
stopping = False

def choose(prompt):
    from ctypes import wintypes as w
    class BrowseInfo(ctypes.Structure):
        _fields_ = [('owner',w.HWND),('root',ctypes.c_void_p),('display',w.LPWSTR),
                    ('title',w.LPCWSTR),('flags',w.UINT),('callback',ctypes.c_void_p),
                    ('param',w.LPARAM),('image',ctypes.c_int)]

    shell = ctypes.windll.shell32
    ole = ctypes.windll.ole32
    shell.SHBrowseForFolderW.restype = ctypes.c_void_p
    check(ole.OleInitialize(None)>=0,'无法初始化 Windows 目录选择器')
    try:
        buf = ctypes.create_unicode_buffer(260)
        info = BrowseInfo(display=ctypes.cast(buf,w.LPWSTR),title=prompt,flags=0x41)
        item = shell.SHBrowseForFolderW(ctypes.byref(info))
        if not item:
            return None
        item = ctypes.c_void_p(item)
        try:
            check(shell.SHGetPathFromIDListW(item,buf),'请选择本地磁盘上的文件夹')
            return Path(buf.value).resolve()
        finally:
            ole.CoTaskMemFree(item)
    finally:
        ole.OleUninitialize()

def open_blog(address):
    if not webbrowser.open(address):
        ctypes.windll.user32.MessageBoxW(None,'请在浏览器打开 '+address,'余白博客',0x10040)

def atomic(path,text):
    temp = path.with_suffix('.tmp')
    temp.write_text(text,encoding='utf8')
    temp.replace(path)

def settings(**values):
    next_config = {**cfg,**values}
    atomic(home/'machine.json',json.dumps(next_config))
    cfg.update(values)

def dest():
    return Path(cfg['dest'])

def snapshot(label):
    global failure
    try:
        path = backup(root,dest(),label)
        settings(last=path,when=now())
        failure = ''
        print('备份完成',path,flush=True)
        return path
    except Exception as e:
        failure = '备份失败，请检查空间或更换目录 · '+str(e)
        print(failure,flush=True)
        raise ValueError(failure) from e

def handle(route,data):
    global candidate,root,session,due,activity
    if route=='manage':
        with closing(connect(root)) as db:
            s = state(db)
            for draft in s['drafts']:
                draft['revision'] = s['versions']['drafts/'+draft['id']]
        try:
            free = round(shutil.disk_usage(dest()).free/1024**3,2)
            history = sorted([p.name for p in dest().glob('余白博客_*.zip')],reverse=True)
        except OSError:
            free,history = None,[]
        return dict(**cfg,root=str(root),free=free,error=failure,trash=s['trash'],drafts=s['drafts'],history=history)
    if route=='backup':
        return snapshot('手动')
    if route=='interval':
        n = data['minutes']
        check(type(n)==int and n>0,'请输入正整数分钟')
        settings(minutes=n)
        due = time.monotonic()+60*n
        return '间隔已保存'
    if route=='choose':
        folder = choose('选择备份保存位置')
        if folder:
            check(not folder.is_relative_to(home/'sites') and folder!=home,'请选择站点工作区之外的目录')
            with tempfile.TemporaryFile(dir=folder):
                pass
            settings(dest=str(folder))
        return str(dest())
    if route=='open':
        check(dest().is_dir(),'备份盘未连接')
        os.startfile(str(dest()))
        return '已打开'
    if route=='preview':
        digest_id = sha(data)
        meta,_ = inspect_site(root)
        if not data.startswith(b'PK') and meta['source']==digest_id:
            return dict(duplicate=True)
        if candidate:
            candidate[2].cleanup()
            candidate = None
        staging = tempfile.TemporaryDirectory(dir=home/'sites')
        try:
            folder = Path(staging.name)
            if data.startswith(b'PK'):
                info = restore(io.BytesIO(data),folder)
            else:
                initialize(folder,data)
                info,_ = inspect_site(folder)
            token = uid()
        except Exception:
            staging.cleanup()
            raise
        candidate = (token,meta['seq'],staging,info)
        return dict(token=token,counts=info['counts'],time=info.get('time','旧版网页'))
    if route=='commit':
        check(candidate and candidate[0]==data['token'],'预览已失效')
        token,seq,staging,info = candidate
        new = Path(staging.name)
        check(inspect_site(root)[0]['seq']==seq,'预览后站点有变化，请重新选择文件')
        meta,_ = inspect_site(new)
        check(all(info[k]==v for k,v in meta.items()),'候选站点已改变')
        snapshot('切换前')
        target = home/'sites'/token
        new.rename(target)
        try:
            settings(active=token)
        except Exception:
            target.rename(new)
            raise
        root = target
        staging.cleanup()
        session = uid()
        candidate = None
        return '已切换'
    if route=='active':
        activity+=1
        return activity
    with closing(connect(root)) as db,db:
        if route=='save':
            check(all(o['key'].split('/')[0]!='resume' for o in data))
            return change(root,db,data)
        if route=='resume':
            if data['ticket']==activity:
                change(root,db,[dict(key='resume/main',value=data['value'])])
            return True
        if route=='empty':
            check(data==state(db)['trash'],'回收站已变化，请重新确认')
            db.execute('DELETE FROM records WHERE deleted IS NOT NULL')
            db.execute('UPDATE meta SET seq=seq+1')
            db.commit()
            cleanup(root,db)
            return '已清空'
    raise ValueError('未知请求')

class Handler(BaseHTTPRequestHandler):
    def log_message(self,*args):
        pass

    def reply(self,value,status=200,mime='application/json; charset=utf-8'):
        body = value if isinstance(value,bytes) else json.dumps(value).encode()
        self.send_response(status)
        self.send_header('Content-Type',mime)
        self.send_header('Content-Length',str(len(body)))
        self.send_header('Cache-Control','no-store')
        self.send_header('X-Frame-Options','DENY')
        self.send_header('X-Content-Type-Options','nosniff')
        self.end_headers()
        self.wfile.write(body)

    def live(self):
        global last_close
        clients.add(self)
        try:
            self.send_response(200)
            self.send_header('Content-Type','text/event-stream')
            self.send_header('Cache-Control','no-store')
            self.end_headers()
            prev = None
            while True:
                msg = ('data: '+json.dumps(failure)+'\n\n') if prev!=failure else ': ping\n\n'
                self.wfile.write(msg.encode())
                self.wfile.flush()
                prev = failure
                time.sleep(1)
        finally:
            last_close = time.monotonic()
            clients.discard(self)

    def request_api(self):
        if self.headers.get('Host')!=host:
            return self.reply('仅限本机',403)
        path = self.path.split('?')[0]
        if self.command=='GET':
            if path=='/api/live' and self.headers.get('Sec-Fetch-Site')=='same-origin':
                return self.live()
            if path=='/api/health':
                return self.reply(cfg['identity'])
            if path=='/':
                return self.reply(page,200,'text/html; charset=utf-8')
            with lock:
                if path=='/api/bootstrap':
                    with closing(connect(root)) as db:
                        return self.reply(dict(**state(db),token=session,error=failure))
                if re.fullmatch(MEDIA+'[a-f0-9]{64}',path):
                    data = (root/'uploads'/path.split('/')[-1]).read_bytes()
                    return self.reply(data,200,image_type(data))
            return self.reply('未找到',404)
        if self.headers.get('Origin')!=url:
            return self.reply('来源无效',403)
        length = int(self.headers['Content-Length'])
        check(0<length<=LIMIT,'文件为空或超过 512 MB')
        raw = self.rfile.read(length)
        with lock:
            if stopping or not secrets.compare_digest(self.headers.get('X-Session',''),session):
                return self.reply('站点已切换或服务重启，请复制未保存输入后刷新',409)
            route = path.removeprefix('/api/')
            result = handle(route,raw if route=='preview' else json.loads(raw))
        self.reply(result)

    def do_GET(self):
        try:
            self.request_api()
        except ConnectionError:
            pass
        except Exception as e:
            self.reply(str(e),409 if isinstance(e,Conflict) else 400)
    do_POST = do_GET

def exclusive():
    file = (home/'instance.lock').open('a+b')
    file.seek(0)
    if os.name=='nt':
        import msvcrt
        msvcrt.locking(file.fileno(),msvcrt.LK_NBLCK,1)
    else:
        import fcntl
        fcntl.flock(file,fcntl.LOCK_EX|fcntl.LOCK_NB)
    return file

def run():
    global home,cfg,root,host,url,page,due,stopping,last_close,failure
    args = argparse.ArgumentParser()
    args.add_argument('--data',type=Path)
    args.add_argument('--headless',action='store_true')
    args.add_argument('--select',action='store_true')
    opt = args.parse_args()
    pointer = APP/'location.txt'
    if os.name=='nt' and not opt.data:
        pointer = Path(os.environ['LOCALAPPDATA'])/'YubaiBlog'/'location.txt'
        pointer.parent.mkdir(exist_ok=True,parents=True)
    home = opt.data
    if not home:
        home = Path(pointer.read_text('utf8')) if pointer.exists() and not opt.select else choose('选择余白站点数据目录（新建请选择空文件夹）')
        if not home:
            return
    home = home.resolve()
    if not opt.data and not opt.select and pointer.exists():
        check((home/'machine.json').is_file(),'上次选择的数据目录不可用，请接回磁盘或重新选择站点')
    check(not home.is_relative_to(APP),'请在程序目录外选择数据文件夹')
    home.mkdir(exist_ok=True,parents=True)
    try:
        held = exclusive()
    except OSError:
        for _ in range(40):
            try:
                cfg = json.loads((home/'machine.json').read_bytes())
                address = 'http://127.0.0.1:'+str(cfg['port'])
                with urllib.request.urlopen(address+'/api/health',timeout=1) as r:
                    if json.load(r)==cfg['identity']:
                        if not opt.headless:
                            open_blog(address)
                        return
            except Exception:
                pass
            time.sleep(.25)
        raise ValueError('站点已锁定，无法核实原服务')
    file = home/'machine.json'
    if not file.exists():
        check(not any(p.name!='instance.lock' for p in home.iterdir()),'非空目录无法初始化，请选择空文件夹')
        (home/'sites').mkdir()
        (home/'backups').mkdir()
        with tempfile.TemporaryDirectory(dir=home/'sites') as tmp:
            initialize(Path(tmp))
            inspect_site(Path(tmp))
            Path(tmp).rename(home/'sites'/'initial')
        cfg = {}
        settings(active='initial',identity=uid(),port=8787,minutes=30,dest=str(home/'backups'))
    cfg = json.loads(file.read_bytes())
    root = home/'sites'/cfg['active']
    inspect_site(root)
    with closing(connect(root)) as db:
        cleanup(root,db)
    if not opt.data:
        atomic(pointer,str(home))
    page = (APP/'dist/index.html').read_bytes().replace(b'<head>',b'<head><meta name="yubai-server" content="2">',1)
    try:
        server = ThreadingHTTPServer(('127.0.0.1',cfg['port']),Handler)
    except OSError:
        server = ThreadingHTTPServer(('127.0.0.1',0),Handler)
        settings(port=server.server_port)
        print('原端口被占用，已换用',cfg['port'])
    host = '127.0.0.1:'+str(server.server_port)
    url = 'http://'+host
    if cfg.get('running'):
        failure = '上次异常停止，最近备份 '+cfg.get('when','暂无')+'。请立即备份。'
    settings(running=True)
    print(url,home,failure,flush=True)
    threading.Thread(target=server.serve_forever,daemon=True).start()
    if not opt.headless:
        open_blog(url)
    due = time.monotonic()+60*cfg['minutes']
    while True:
        time.sleep(.4)
        with lock:
            closing_site = not clients and last_close and time.monotonic()-last_close>6
            if not closing_site and time.monotonic()<due:
                continue
            try:
                snapshot('退出' if closing_site else '定时')
                if closing_site and not clients:
                    stopping = True
                    settings(running=False)
                    break
            except ValueError:
                if closing_site:
                    last_close = time.monotonic()+24
                    if not opt.headless:
                        open_blog(url+'/#backup-error')
            due = time.monotonic()+60*cfg['minutes']
    if candidate:
        candidate[2].cleanup()
    server.shutdown()
    server.server_close()
    held.close()

if __name__=='__main__':
    run()
