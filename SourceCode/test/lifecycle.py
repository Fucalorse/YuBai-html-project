"""Real timer and unavailable destination, in a disposable site."""
import tempfile,subprocess,sys,urllib.request as http,json,time
from pathlib import Path
app=Path(__file__).resolve().parents[1]
with tempfile.TemporaryDirectory(dir=app.parent) as folder:
    server=subprocess.Popen([sys.executable,'server.py','--data',folder,'--headless'],cwd=app,stdout=subprocess.PIPE,encoding='utf8')
    try:
        url=next(line for line in server.stdout if line.startswith('http')).split()[0]
        def get(path):
            return json.load(http.urlopen(url+'/api/'+path))
        token=get('bootstrap')['token']
        def send(path,data):
            return json.load(http.urlopen(http.Request(url+'/api/'+path,json.dumps(data).encode(),{'Origin':url,'X-Session':token})))
        send('interval',{'minutes':1})
        a=http.urlopen(http.Request(url+'/api/live',headers={'Sec-Fetch-Site':'same-origin'}))
        assert send('manage',{})['minutes']==1
        folder=Path(folder)
        dest=folder/'backups'
        for i in range(68):
            if list(dest.glob('*定时*.zip')):break
            time.sleep(1)
        assert list(dest.glob('*定时*.zip'))
        print('timer OK',flush=True)
        dest.rename(folder/'offline')
        a.close()
        time.sleep(11)
        assert '备份失败' in send('manage',{})['error']
        (folder/'offline').rename(dest)
        b=http.urlopen(http.Request(url+'/api/live',headers={'Sec-Fetch-Site':'same-origin'}))
        send('backup',{})
        b.close()
        server.wait(timeout=15)
        assert len(list(dest.glob('*.zip')))==3 and list(dest.glob('*退出*.zip'))
        print('PASS')
    finally:
        if server.poll() is None:server.terminate();server.wait()
