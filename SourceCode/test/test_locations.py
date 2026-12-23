import tempfile, unittest
from unittest.mock import patch
import server as app
from storage import *

class Locations(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory(dir=APP.parent)
        self.addCleanup(tmp.cleanup)
        self.base = Path(tmp.name)
        app.home = app.root = self.base/'old'
        initialize(app.root)
        (app.root/'backup').mkdir()
        app.cfg = {}
        app.settings(minutes=30)
        app.failure = ''

    def test_backup_locations(self):
        for name in ('custom','backups'):
            folder = app.home/name
            folder.mkdir()
            history = Path(backup(app.home,folder,'历史'))
            original = history.read_bytes()
            app.settings(custom=name=='custom',dest=str(folder),last=str(history))
            app.load_site()
            info = app.handle('manage',{})
            self.assertEqual(info['root'],str(app.home))
            self.assertEqual(info['dest'],str(app.home/'backup'))
            self.assertNotIn('custom',info)
            self.assertEqual(history.read_bytes(),original)
            self.assertTrue(Path(info['last']).is_file())
            self.assertEqual(info['backupBytes'],sum(p.stat().st_size for p in app.dest().glob('*.zip')))
            with self.assertRaises(ValueError):
                app.handle('choose',{})

    def test_new_executable(self):
        exe = self.base/'YuBai.exe'
        exe.touch()
        previous = self.base/'location.txt'
        previous.write_text(str(app.home))
        path = app.location_file(self.base,exe)
        self.assertFalse(path.exists())
        with patch.object(app,'choose',return_value=None):
            self.assertIsNone(app.select_home(path,False))
        self.assertFalse(path.exists())
        self.assertEqual(previous.read_text(),str(app.home))
        path.write_text(str(app.home))
        self.assertEqual(app.select_home(app.location_file(self.base,exe),False),app.home)
        with patch.object(app,'choose',return_value=None):
            self.assertIsNone(app.select_home(path,True))
        self.assertEqual(path.read_text(),str(app.home))
        copy = self.base/'另一份.exe'
        copy.touch()
        self.assertNotEqual(app.location_file(self.base,copy),path)

    def test_cancel_move(self):
        with patch.object(app,'choose',return_value=None):
            self.assertEqual(app.handle('move',{}),'已取消')
        self.assertEqual(app.root,self.base/'old')
        self.assertEqual(app.handle('manage',{})['history'],[])

    def test_move(self):
        app.pointer = self.base/'location.txt'
        app.held = app.exclusive()
        self.addCleanup(lambda:app.held.close())
        source = app.root
        target = self.base/'新站'
        target.mkdir()
        with closing(connect(source)) as db,db:
            image = io.BytesIO()
            Image.new('RGB',(8,8)).save(image,'PNG')
            photo = 'data:image/png;base64,'+base64.b64encode(image.getvalue()).decode()
            change(source,db,[
                dict(key='posts/blue-hour',rev=1,action='delete'),
                dict(key='gallery/photo',rev=0,value=dict(id='photo',image=photo)),
                dict(key='profile/main',rev=1,value=dict(name='余白')),
                dict(key='drafts/x',rev=0,value=dict(base=0,post='',form=dict(body='草稿'))),
                dict(key='resume/main',value=dict(search='page=articles',query='词',draft='x',y=23,index=2,offset=3,ratio=.4))])
            before = state(db)
        with patch.object(app,'choose',return_value=target):
            app.handle('move',{})
        self.assertEqual(app.pointer.read_text(),str(target))
        with closing(connect(target)) as db:
            self.assertEqual(state(db),before)
        self.assertEqual(app.dest(),target/'backup')
        self.assertEqual(inspect_site(source),inspect_site(target))
        self.assertTrue(list((source/'backup').glob('*迁移前*.zip')))
        self.assertFalse((target/'sites').exists())
        info = app.handle('manage',{})
        self.assertTrue(info['elsewhere'])
        self.assertEqual(info['history'],[])
        self.assertEqual(Path(app.snapshot('手动')).parent,target/'backup')

    def test_failed_move(self):
        target = self.base/'missing'
        source = app.root
        before = inspect_site(source)
        with patch.object(app,'choose',return_value=target):
            with self.assertRaises((ValueError,OSError)):
                app.handle('move',{})
            target.mkdir()
            with patch.object(app.shutil,'disk_usage',return_value=app.shutil._ntuple_diskusage(1,1,0)):
                with self.assertRaisesRegex(ValueError,'空间'):
                    app.handle('move',{})
            with patch.object(app,'restore',side_effect=OSError('中断')):
                with self.assertRaises(OSError):
                    app.handle('move',{})
        self.assertEqual(app.root,source)
        self.assertEqual(inspect_site(source),before)
        self.assertFalse((target/'config.json').exists())

    def test_upgrade_restored_empty_site(self):
        old = app.home
        (old/'config.json').unlink()
        (old/'sites').mkdir()
        (old/'backup').rename(old/'backups')
        active = old/'sites'/'restored'
        active.mkdir()
        for name in ('data','uploads','staging'):
            (old/name).rename(active/name)
        initialize(old/'sites'/'initial')
        with closing(connect(active)) as db,db:
            change(active,db,[dict(key='posts/'+p['id'],rev=1,action='delete') for p in state(db)['posts']])
        legacy = dict(active='restored',dest=str(old/'backups'),minutes=12,port=8787,identity=uid())
        (old/'machine.json').write_text(json.dumps(legacy))
        history = Path(backup(active,old/'backups','手动'))
        original = history.read_bytes()
        with patch.object(app,'verify_copy',side_effect=OSError('模拟中断')):
            with self.assertRaises(OSError):
                app.upgrade()
        self.assertFalse((old/'config.json').exists())
        app.upgrade()
        self.assertEqual(inspect_site(old),inspect_site(active))
        self.assertEqual(inspect_site(old)[0]['counts']['posts'],0)
        self.assertEqual(json.loads((old/'machine.json').read_bytes()),legacy)
        self.assertEqual(history.read_bytes(),original)
        self.assertEqual(app.cfg['minutes'],12)
        self.assertEqual(app.dest(),old/'backup')
        self.assertTrue(list((old/'backup').glob('*升级前*.zip')))

    def test_interrupted_restore(self):
        original = inspect_site(app.home)
        previous = app.home/'staging'/'previous'
        previous.mkdir()
        (app.home/'data').rename(previous/'data')
        (app.home/'data').mkdir()
        app.rollback(app.home)
        self.assertEqual(inspect_site(app.home),original)
