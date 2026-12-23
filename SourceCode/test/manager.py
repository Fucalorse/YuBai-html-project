from pathlib import Path
import tempfile,subprocess,sys
from playwright.sync_api import sync_playwright
app=Path(__file__).resolve().parents[1]
with tempfile.TemporaryDirectory(dir=app.parent) as folder,sync_playwright() as pw:
 s=subprocess.Popen([sys.executable,'server.py','--data',folder,'--headless'],cwd=app,stdout=subprocess.PIPE,text=True)
 try:
  url=next(l for l in s.stdout if l.startswith('http')).split()[0]
  browser=pw.chromium.launch(executable_path='/usr/bin/chromium',args=['--no-sandbox','--disable-gpu'])
  for width in [1280,600]:
   for scale in [1,1.25,1.5]:
    p=browser.new_page(viewport={'width':int(width/scale),'height':int(900/scale)},device_scale_factor=scale)
    p.goto(url)
    p.locator('[aria-label=外观]').click()
    buttons=p.locator('.appearance .row.action')
    def padding(x,y):
     assert buttons.evaluate_all("""(buttons,[x,y])=>buttons.length===2 && buttons.every(b=>{
       const s=getComputedStyle(b)
       return s.paddingLeft===x && s.paddingRight===x && s.paddingTop===y && s.paddingBottom===y
         && b.scrollWidth<=b.clientWidth+1 && b.getBoundingClientRect().right<=b.closest('dialog').getBoundingClientRect().right
     })""",[str(x)+'px',str(y)+'px'])
    padding(18,11)
    if width==1280 and scale==1:
     p.keyboard.press('Control+Shift+d')
     p.locator('.inspector .tabstrip').get_by_text('布局').click()
     p.locator('input[name=buttonX]').fill('26')
     padding(26,11)
     p.locator('input[name=buttonY]').fill('16')
     padding(26,16)
     p.locator('.inspector [role=status]').filter(has_text='已保存').wait_for(timeout=5000)
     p.reload()
     p.locator('[aria-label=外观]').click()
     padding(26,16)
     p.keyboard.press('Control+Shift+d')
     p.locator('.inspector .tabstrip').get_by_text('布局').click()
     p.get_by_label('重置按钮左右间距').click()
     padding(18,16)
     p.get_by_label('重置按钮上下间距').click()
     padding(18,11)
     p.locator('.inspector [role=status]').filter(has_text='已保存').wait_for(timeout=5000)
     p.get_by_label('关闭调试').click()
    p.locator('.appearance button').filter(has_text='数据管理').click()
    p.get_by_text('立即备份').wait_for()
    card=p.locator('.manager fieldset section')
    assert card.count()==1 and card.inner_text().count(folder)==1
    assert 'backup' in card.inner_text() and '0 份' in card.inner_text()
    assert not card.locator('[type=checkbox]').count()
    assert card.get_by_text('打开备份文件夹').get_attribute('title')==str(Path(folder)/'backup')
    p.once('dialog',lambda d:d.dismiss())
    p.get_by_text('更改位置并迁移').click()
    assert p.get_by_text('立即备份').is_enabled()
    p.wait_for_timeout(450)
    def check_targets():
     return p.evaluate("""()=>{
      const rect=e=>e.getBoundingClientRect(), close=document.querySelector('.manager header button'),
       c=rect(close), i=rect(close.querySelector('svg')), tab=document.querySelector('.manager .popbody>div.row button:last-child'), t=rect(tab)
      const hit=(x,y)=>document.elementFromPoint(x,y).closest('button')
      return [Math.abs(i.x+i.width/2-c.x-c.width/2)<.1,Math.abs(i.y+i.height/2-c.y-c.height/2)<.1,
       getComputedStyle(close).borderRadius==='50%',hit(c.x+c.width/2,c.y+c.height/2)===close,
       hit(t.x+2,t.y+t.height/2)===tab,hit(t.right-2,t.y+t.height/2)===tab,
       !hit(t.x-4,t.y+t.height/2),hit(t.x+t.width/2,t.y+t.height/2)===tab]
     }""")
    assert all(check_targets()),check_targets()
    tab=p.get_by_text('迁移与恢复')
    box=tab.bounding_box()
    p.mouse.click(box['x']-4,box['y']+box['height']/2)
    assert p.get_by_text('立即备份').is_visible()
    tab.hover()
    assert tab.evaluate("e=>e.matches(':hover') && getComputedStyle(e).cursor==='pointer'")
    tab.click()
    p.get_by_text('选择文件并预览').wait_for()
    assert all(check_targets()),check_targets()
    p.locator('.manager header button').click()
    assert not p.locator('.manager').count()
    print(width,scale,'PASS',flush=True)
    p.close()
 finally:s.terminate();s.wait()
