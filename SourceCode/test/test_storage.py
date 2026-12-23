import tempfile,unittest
from storage import *

class Site(unittest.TestCase):
    def setUp(self):
        self.temp=tempfile.TemporaryDirectory(dir=APP.parent)
        self.addCleanup(self.temp.cleanup)
        self.home=Path(self.temp.name)
        self.root=self.home/'site'
        initialize(self.root)
        self.db=connect(self.root)
        self.addCleanup(self.db.close)

    def write(self,*ops):
        with self.db:
            return change(self.root,self.db,ops)

    def test_conflict(self):
        post=state(self.db)['posts'][0]
        op=dict(key='posts/'+post['id'],rev=1,value=dict(post,title='新版本'))
        self.write(op)
        with self.assertRaises(Conflict):
            self.write(dict(key='posts/blue-hour',rev=1,action='delete'),op)
        self.assertEqual(len(state(self.db)['posts']),4)
        self.assertEqual(state(self.db)['posts'][0]['title'],'新版本')

    def test_empty(self):
        for p in state(self.db)['posts']:
            self.write(dict(key='posts/'+p['id'],rev=1,action='delete'))
        file=backup(self.root,self.home,'手动')
        restore(file,self.home/'empty')
        with closing(connect(self.home/'empty')) as db:
            self.assertEqual(state(db)['posts'],[])
            self.assertEqual(len(state(db)['trash']),4)

    def test_recycle(self):
        buf=io.BytesIO()
        Image.new('RGB',(6,9)).save(buf,'PNG')
        img='data:image/png;base64,'+base64.b64encode(buf.getvalue()).decode()
        for kind in KINDS[1:]:
            v=dict(id='x',name='余白',text='内容',url='https://example.org')
            if kind in ('moments','gallery'):v['image']=img
            self.write(dict(key=kind+'/x',value=v,rev=0))
        for kind in KINDS:
            key=kind+'/'+('blue-hour' if kind=='posts' else 'x')
            self.write(dict(key=key,rev=1,action='delete'))
            self.assertEqual(len(state(self.db)['trash']),1)
            self.write(dict(key=key,rev=2,action='restore'))
            self.assertFalse(state(self.db)['trash'])
        self.write(dict(key='gallery/x',rev=3,action='delete'))
        with self.db:
            self.db.execute("UPDATE records SET deleted='2020-01-01' WHERE deleted IS NOT NULL")
        self.assertEqual(len(state(self.db)['trash']),1)
        old=backup(self.root,self.home,'保护')
        with self.db:
            self.db.execute('DELETE FROM records WHERE deleted IS NOT NULL')
        cleanup(self.root,self.db)
        self.assertEqual((self.root/'uploads'/sha(buf.getvalue())).read_bytes(),buf.getvalue())
        self.assertEqual(restore(old,self.home/'old')['counts']['trash'],1)

    def test_history(self):
        first=Path(backup(self.root,self.home,'定时'))
        before=first.read_bytes()
        for i in range(31):
            backup(self.root,self.home,'手动')
        self.assertEqual(len(list(self.home.glob('*.zip'))),32)
        self.assertEqual(first.read_bytes(),before)
        restore(first,self.home/'first')

    def test_bad_archive(self):
        file=backup(self.root,self.home,'手动')
        with zipfile.ZipFile(file,'a') as z:z.writestr('../bad','oops')
        with self.assertRaises(ValueError):restore(file,self.home/'badzip')
        with self.assertRaises(OSError):backup(self.root,self.home/'absent','退出')
        self.assertEqual(len(state(self.db)['posts']),4)

    def test_import(self):
        site={**SEED['site'],'gallery':[dict(id='badPhoto',image='broken')]}
        def html(s):
            return ('<script id="blog-articles">[]</script><script id="site-data">'+json.dumps(dict(site=s,omitted=[p['id'] for p in SEED['posts']]))+'</script>').encode()
        with self.assertRaisesRegex(ValueError,'badPhoto'):initialize(self.home/'bad',html(site))
        initialize(self.home/'zero',html(SEED['site']))
        self.assertEqual(inspect_site(self.home/'zero')[0]['counts']['posts'],0)
