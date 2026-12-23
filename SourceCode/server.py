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
    callback = ctypes.WINFUNCTYPE(ctypes.c_int,w.HWND,w.UINT,w.LPARAM,w.LPARAM)
    class BrowseInfo(ctypes.Structure):
        _fields_ = [('owner',w.HWND),('root',ctypes.c_void_p),('display',w.LPWSTR),
                    ('title',w.LPCWSTR),('flags',w.UINT),('callback',callback),
                    ('param',w.LPARAM),('image',ctypes.c_int)]

    user = ctypes.windll.user32
    user.GetForegroundWindow.restype = w.HWND
    previous = user.GetForegroundWindow()
    user.CreateWindowExW.restype = w.HWND

    @callback
    def on_browse(hwnd,message,param,data):
        if message==1:  # BFFM_INITIALIZED
            dialog = w.HWND(hwnd)
            # HWND_TOPMOST only applies to this temporary dialog.
            user.ShowWindow(dialog,5)
            user.SetWindowPos(dialog,w.HWND(-1),0,0,0,0,0x0001|0x0002)
            user.SetForegroundWindow(dialog)
        return 0

    shell = ctypes.windll.shell32
    ole = ctypes.windll.ole32
    shell.SHBrowseForFolderW.restype = ctypes.c_void_p
    check(ole.OleInitialize(None)>=0,'无法初始化 Windows 目录选择器')
    owner = None
    try:
        buf = ctypes.create_unicode_buffer(260)
        # A hidden WS_EX_TOOLWINDOW | WS_EX_TOPMOST owner keeps the picker
        # above normal windows without a separate Python taskbar button.
        owner = w.HWND(user.CreateWindowExW(0x80|0x08,'STATIC','余白博客',0x80000000,
                                           0,0,0,0,None,None,None,None))
        info = BrowseInfo(owner=owner,display=ctypes.cast(buf,w.LPWSTR),title=prompt,flags=0x41,callback=on_browse)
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
        if owner:
            user.DestroyWindow(owner)
        if previous and user.IsWindow(w.HWND(previous)):
            user.SetForegroundWindow(w.HWND(previous))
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
    atomic(home/'config.json',json.dumps(next_config))
    cfg.update(values)

def dest():
    return home/'backup'

def snapshot(label):
    global failure
    try:
        path = backup(root,dest(),label)
        settings(last=path,when=now())
        failure = ''
        print('备份完成',path,flush=True)
        return path
    except Exception as e:
        failure = '备份失败，请检查备份目录、权限和空间后重试 · '+str(e)
        print(failure,flush=True)
        raise ValueError(failure) from e

def verify_copy(source,target):
    check(inspect_site(source)==inspect_site(target),'站点记录或图片不一致')
    with closing(connect(source)) as a, closing(connect(target)) as b:
        query = 'SELECT * FROM records ORDER BY rowid'
        check(a.execute(query).fetchall()==b.execute(query).fetchall(),'记录内容不一致')

def upgrade():
    global cfg
    legacy = json.loads((home/'machine.json').read_bytes())
    active = (home/'sites'/legacy.pop('active')).resolve()
    check(active.parent==home/'sites','旧站目录无效')
    inspect_site(active)
    marker = home/'.upgrade'
    names = ('data','uploads','staging')
    if marker.is_file():
        # An interrupted installation has no config yet. Keep its partial copy aside.
        partial = home/('interrupted-'+uid())
        partial.mkdir()
        for name in names:
            if (home/name).exists():
                (home/name).rename(partial/name)
        marker.unlink()
    check(not any((home/n).exists() for n in names),'根目录已有同名数据，请先核对旧站文件')
    legacy.pop('dest',None)
    legacy.pop('custom',None)
    dest().mkdir(exist_ok=True)
    path = backup(active,dest(),'升级前')
    with tempfile.TemporaryDirectory(dir=home) as tmp:
        new = Path(tmp)
        restore(path,new)
        verify_copy(active,new)
        marker.touch(exist_ok=False)
        try:
            for name in names:
                (new/name).rename(home/name)
            verify_copy(active,home)
            cfg = legacy
            settings(last=path,when=now())
        except Exception:
            for name in names:
                if (home/name).exists():
                    (home/name).rename(new/name)
            raise
        finally:
            marker.unlink(missing_ok=True)

def move():
    global home,root,held,candidate
    folder = choose('选择新的空数据目录')
    if not folder:
        return '已取消'
    check(folder.is_dir() and not folder.is_relative_to(home) and not folder.is_relative_to(APP)
          and not any(p.name!='instance.lock' for p in folder.iterdir()),'请选择当前站点之外的可用空目录')
    new_lock = exclusive(folder)
    try:
        check(not any(p.name!='instance.lock' for p in folder.iterdir()),'目标目录非空')
        path = snapshot('迁移前')
        with zipfile.ZipFile(path) as z:
            check(shutil.disk_usage(folder).free>sum(i.file_size for i in z.infolist()),'目标磁盘空间不足')
        restore(path,folder)
        verify_copy(root,folder)
        (folder/'backup').mkdir()
        new = dict(cfg,identity=uid())
        atomic(folder/'config.json',json.dumps(new))
        settings(running=False)
        try:
            if pointer:
                atomic(pointer,str(folder))
        except Exception:
            settings(running=True)
            raise
    except Exception:
        new_lock.close()
        raise
    old_lock,held = held,new_lock
    home = root = folder
    cfg.update(new)
    old_lock.close()
    if candidate:
        candidate[2].cleanup()
        candidate = None
    return '迁移完成，原目录与历史备份已保留'

def handle(route,data):
    global candidate,root,session,due,activity
    if route=='move':
        return move()
    if route=='manage':
        with closing(connect(root)) as db:
            s = state(db)
            for draft in s['drafts']:
                draft['revision'] = s['versions']['drafts/'+draft['id']]
        try:
            free = round(shutil.disk_usage(dest()).free/1024**3,2)
            files = [p for p in dest().glob('余白博客_*.zip') if p.is_file()]
            history = sorted([p.name for p in files],reverse=True)
            size = sum(p.stat().st_size for p in files)
        except OSError:
            free,history,size = None,[],None
        used = sum(p.stat().st_size for name in ('data','uploads') for p in (root/name).iterdir() if p.is_file())
        return dict(**cfg,root=str(root),dest=str(dest()),free=free,error=failure,trash=s['trash'],drafts=s['drafts'],
                    history=history,backupBytes=size,dataBytes=used,
                    elsewhere=bool(cfg.get('last') and Path(cfg['last']).parent!=dest()))
    if route=='backup':
        return snapshot('手动')
    if route=='interval':
        n = data['minutes']
        check(type(n)==int and n>0,'请输入正整数分钟')
        settings(minutes=n)
        due = time.monotonic()+60*n
        return '间隔已保存'
    if route in ('open','open-data'):
        folder = home if route=='open-data' else dest()
        check(folder.is_dir(),'磁盘未连接')
        os.startfile(str(folder))
        return '已打开'
    if route=='preview':
        digest_id = sha(data)
        meta,_ = inspect_site(root)
        if not data.startswith(b'PK') and meta['source']==digest_id:
            return dict(duplicate=True)
        if candidate:
            candidate[2].cleanup()
            candidate = None
        staging = tempfile.TemporaryDirectory(dir=home/'staging')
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
        previous = home/'staging'/'previous'
        previous.mkdir()
        try:
            for name in ('data','uploads'):
                (home/name).rename(previous/name)
                (new/name).rename(home/name)
            inspect_site(home)
            previous.rename(new/'previous')
        except Exception:
            rollback(home)
            raise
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

def exclusive(folder=None):
    file = ((folder or home)/'instance.lock').open('a+b')
    file.seek(0)
    if os.name=='nt':
        import msvcrt
        msvcrt.locking(file.fileno(),msvcrt.LK_NBLCK,1)
    else:
        import fcntl
        fcntl.flock(file,fcntl.LOCK_EX|fcntl.LOCK_NB)
    return file

def rollback(folder):
    previous = folder/'staging'/'previous'
    if previous.exists():
        for name in ('data','uploads'):
            if (previous/name).exists():
                if (folder/name).exists():
                    shutil.rmtree(folder/name)
                (previous/name).rename(folder/name)
        previous.rmdir()

def load_site():
    global cfg,root
    file = home/'config.json'
    root = home
    if file.exists():
        cfg = json.loads(file.read_bytes())
        rollback(home)
        dest().mkdir(exist_ok=True)
        if 'dest' in cfg:
            # Previous builds stored an independent backup path. Leave those ZIPs untouched.
            cfg.pop('dest')
            cfg.pop('custom',None)
            snapshot('升级前')
    elif (home/'machine.json').exists():
        upgrade()
    else:
        check(not any(p.name!='instance.lock' for p in home.iterdir()),'非空目录无法初始化，请选择空文件夹')
        initialize(home)
        dest().mkdir()
        cfg = {}
        settings(identity=uid(),port=8787,minutes=30)
    inspect_site(root)
    with closing(connect(root)) as db:
        cleanup(root,db)

def location_file(folder,exe):
    # Bind the remembered site to this copy, including replacements at the same path.
    stat = exe.stat()
    key = sha(f'{exe}:{stat.st_ino}:{stat.st_mtime_ns}:{getattr(stat,"st_birthtime_ns",0)}'.encode())
    return folder/('location-'+key+'.txt')

def select_home(pointer,force):
    if force or not pointer.exists():
        return choose('选择余白数据根目录（新建选空文件夹，沿用请选择原站根目录）')
    folder = Path(pointer.read_text('utf8'))
    check((folder/'config.json').is_file() or (folder/'machine.json').is_file(),
          '上次选择的数据目录不可用，请接回磁盘或重新选择站点')
    return folder

def run():
    global held,pointer,home,cfg,root,host,url,page,due,stopping,last_close,failure
    args = argparse.ArgumentParser()
    args.add_argument('--data',type=Path)
    args.add_argument('--headless',action='store_true')
    args.add_argument('--select',action='store_true')
    opt = args.parse_args()
    home = opt.data
    pointer = None
    if not home:
        pointer = APP/'location.txt'
        if os.name=='nt':
            folder = Path(os.environ['LOCALAPPDATA'])/'YubaiBlog'
            pointer = location_file(folder,Path(os.environ.get('YUBAI_EXE',__file__)))
        home = select_home(pointer,opt.select)
        if not home:
            return
        pointer.parent.mkdir(exist_ok=True,parents=True)
    home = home.resolve()
    check(not home.is_relative_to(APP),'请在程序目录外选择数据文件夹')
    home.mkdir(exist_ok=True,parents=True)
    try:
        held = exclusive()
    except OSError:
        for _ in range(40):
            try:
                cfg = json.loads((home/'config.json').read_bytes())
                address = 'http://127.0.0.1:'+str(cfg['port'])
                with urllib.request.urlopen(address+'/api/health',timeout=1) as r:
                    if json.load(r)==cfg['identity']:
                        if pointer:
                            atomic(pointer,str(home))
                        if not opt.headless:
                            open_blog(address)
                        return
            except Exception:
                pass
            time.sleep(.25)
        raise ValueError('站点已锁定，无法核实原服务')
    load_site()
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
