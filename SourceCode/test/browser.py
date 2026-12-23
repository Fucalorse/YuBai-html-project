import json, tempfile, subprocess, sys, time
from pathlib import Path
from playwright.sync_api import sync_playwright, expect
app=Path(__file__).resolve().parents[1]
with tempfile.TemporaryDirectory(dir=app.parent) as folder, sync_playwright() as pw:
    server=subprocess.Popen([sys.executable,'server.py','--data',folder,'--headless'],cwd=app,stdout=subprocess.PIPE,encoding='utf8')
    try:
        url=next(line for line in server.stdout if line.startswith("http")).split()[0]
        print(url,flush=True)
        browser=pw.chromium.launch(executable_path='/usr/bin/chromium',args=['--no-sandbox','--disable-gpu'])
        def page(path=''):
            p=browser.new_page(reduced_motion='reduce')
            p.set_default_timeout(6000)
            p.on('pageerror',lambda e: print('JS',e))
            p.on('response',lambda r: print('http',r.status,r.url) if r.status>=400 else None)
            p.goto(url+path)
            return p
        a=page()
        a.locator('.nav-tab.primary').click()
        a.locator('[name=body]').fill('未完草稿\n```js')
        expect(a.get_by_text('草稿已保存')).to_be_visible()
        b=page()
        expect(b.locator('[name=body]')).to_have_value('未完草稿\n```js')
        b.locator('[name=title]').fill('测试发表')
        b.locator('form button.primary').click()
        expect(b.locator('h3').get_by_text('测试发表')).to_be_visible()
        a.locator('[name=title]').fill('SECRET_TEST_7cd312')
        expect(a.get_by_text('保存失败',exact=True)).to_be_visible()
        a.close()
        b.reload()
        b.locator('[aria-label=外观]').click()
        b.locator(".appearance button").filter(has_text="数据管理").click()
        b.get_by_text('立即备份').click()
        expect(b.locator('.manager [role=status]')).to_contain_text('.zip')
        print('manager OK')
        b.get_by_text('迁移与恢复').click()
        file=next(Path(folder).glob('backups/*.zip'))
        b.locator('.manager input[type=file]').set_input_files(str(file))
        expect(b.get_by_text('确认切换站点')).to_be_visible()
        b.wait_for_timeout(600)
        b.on('dialog',lambda d:d.accept())
        b.get_by_text('确认切换站点').click()
        expect(b.locator('.manager')).to_have_count(0)
        expect(b.locator('h3').get_by_text('测试发表')).to_be_visible()
        with b.expect_download() as download:
            b.get_by_role('button',name='导出网页').click()
        target=Path(folder)/'export.html'
        download.value.save_as(target)
        b.close()
        server.wait(timeout=16)
        assert list(Path(folder).glob('backups/*退出*.zip'))
        offline=browser.new_page()
        offline.route("**/*",lambda r:r.fulfill(path=str(target),content_type="text/html; charset=utf-8") if r.request.resource_type=="document" else r.abort())
        offline.goto("http://127.0.0.1/export.html")
        expect(offline.locator('h3').get_by_text('测试发表')).to_be_attached()
        assert 'SECRET_TEST_7cd312' not in target.read_text()
        print('PASS')
    finally:
        if server.poll() is None: server.terminate();server.wait()
