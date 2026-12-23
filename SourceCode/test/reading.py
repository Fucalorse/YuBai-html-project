import subprocess,tempfile,sys,json
from pathlib import Path
from playwright.sync_api import sync_playwright,expect
app=Path(__file__).resolve().parents[1]
with tempfile.TemporaryDirectory(dir=app.parent) as folder, sync_playwright() as pw:
    cmd=[sys.executable,'server.py','--data',folder,'--headless']
    server=subprocess.Popen(cmd,cwd=app,stdout=subprocess.PIPE,encoding='utf8')
    try:
        url=next(line for line in server.stdout if line.startswith('http')).split()[0]
        subprocess.run(cmd,cwd=app,check=True,timeout=5)
        browser=pw.chromium.launch(executable_path='/usr/bin/chromium',args=['--no-sandbox','--disable-gpu'])
        def new(width,path=''):
            p=browser.new_page(viewport={'width':width,'height':610},reduced_motion='reduce')
            p.set_default_timeout(8000)
            p.on('pageerror',lambda e:print('JS',e))
            p.goto(url+path)
            return p
        a=new(1250,'/?page=articles')
        a.locator('[data-article-id=liquid-light]').click()
        box=a.locator('.detail-scroll')
        box.wait_for()
        a.wait_for_timeout(800)
        box.hover()
        a.mouse.wheel(0,500)
        a.wait_for_timeout(800)
        state=a.request.get(url+'/api/bootstrap').json()['resume']
        print(state)
        assert state['ratio']>0
        b=new(900)
        b.locator('.detail-scroll').wait_for()
        b.wait_for_timeout(800)
        assert b.locator('.detail-scroll').evaluate('e=>e.scrollTop')>0
        a.close()
        b.locator('.manage').click()
        b.locator('.remove-post').click()
        b.get_by_text('确认删除').click()
        expect(b.locator('.detail-scroll')).to_have_count(0)
        b.locator('[aria-label=外观]').click()
        b.locator('.appearance button').filter(has_text='数据管理').click()
        b.get_by_role('button',name='回收站',exact=True).click()
        b.get_by_role('button',name='还原',exact=True).click()
        expect(b.locator('[data-article-id=liquid-light]')).to_have_count(1)
        b.goto(url+'/?page=gallery')
        b.locator('.shelf button.action').click()
        b.locator('[name=picture]').set_input_files(str(app/'public/wallpaper.png'))
        b.locator('form button.action').click()
        expect(b.locator('img[src^="/api/assets/"]')).to_have_count(1,timeout=15000)
        b.reload()
        expect(b.locator('img[src^="/api/assets/"]')).to_have_count(1)
        b.close()
        server.wait(timeout=20)
        print('PASS')
    finally:
        if server.poll() is None:server.terminate();server.wait()
