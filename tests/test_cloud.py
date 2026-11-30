import importlib.util, json, os, pathlib, tempfile, threading, unittest, urllib.request, urllib.error
ROOT=pathlib.Path(__file__).resolve().parents[1]
TEMP=tempfile.TemporaryDirectory();os.environ['DATA_DIR']=TEMP.name
spec=importlib.util.spec_from_file_location('app',ROOT/'server/app.py');app=importlib.util.module_from_spec(spec);spec.loader.exec_module(app)
class CloudTests(unittest.TestCase):
 @classmethod
 def setUpClass(cls):
  cls.server=app.ThreadingHTTPServer(('127.0.0.1',0),app.Handler);cls.url='http://127.0.0.1:'+str(cls.server.server_port)
  threading.Thread(target=cls.server.serve_forever,daemon=True).start()
 @classmethod
 def tearDownClass(cls):cls.server.shutdown();cls.server.server_close()
 def request(self,path,body=None,origin=None):
  headers={'Content-Type':'application/json'}
  if origin:headers['Origin']=origin
  req=urllib.request.Request(self.url+path,json.dumps(body).encode() if body is not None else None,headers)
  try:
   with urllib.request.urlopen(req) as r:return r.status,r.read()
  except urllib.error.HTTPError as e:return e.code,e.read()
 def test_password_persistence_and_conflict(self):
  state={'version':1,'players':[],'active':None,'logs':[],'history':[]}
  code,data=self.request('/api/saves',{'name':'测试家庭局','password':'test-only-password','state':state});self.assertEqual(code,201);save=json.loads(data);sid=save['id']
  code,data=self.request('/api/saves');self.assertNotIn(b'test-only-password',data);self.assertNotIn(b'"state"',data)
  for action in ['open','write']:
   code,_=self.request('/api/saves/'+sid+'/'+action,{'password':'wrong-password','state':state,'revision':1});self.assertEqual(code,403)
  code,data=self.request('/api/saves/'+sid+'/open',{'password':'test-only-password'});self.assertEqual(code,200);self.assertEqual(json.loads(data)['state'],state)
  state['logs']=[{'time':'now','player':'银行','text':'测试保存'}]
  code,_=self.request('/api/saves/'+sid+'/write',{'password':'test-only-password','state':state,'revision':1});self.assertEqual(code,200)
  code,_=self.request('/api/saves/'+sid+'/write',{'password':'test-only-password','state':{'version':1,'players':[],'logs':[]},'revision':1});self.assertEqual(code,409)
  # A fresh DB connection, like a server restart, retains the saved contents.
  with app.database() as db:row=db.execute('SELECT data,password FROM saves WHERE id=?',(sid,)).fetchone()
  self.assertEqual(json.loads(row[0]),state);self.assertNotEqual(row[1],b'test-only-password')
 def test_origin_and_invalid_requests(self):
  state={'version':1,'players':[],'logs':[]}
  code,_=self.request('/api/saves',{'name':'test','password':'12345678','state':state},'https://evil.example');self.assertEqual(code,403)
  code,_=self.request('/api/saves',{'name':'test','password':'short','state':state});self.assertEqual(code,400)
  code,_=self.request('/api/saves',{'name':'test','password':'12345678','state':{}});self.assertEqual(code,400)
  code,_=self.request('/api/tts',{'text':'hi','voice':'arbitrary','rate':'+0%'});self.assertEqual(code,400)
  code,_=self.request('/../server/app.py');self.assertEqual(code,404)
 def test_frontend_no_local_service(self):
  code,data=self.request('/');self.assertEqual(code,200);self.assertNotIn(b'127.0.0.1:8787',data);self.assertIn(b"NEURAL_BASE='/api'",data)
  code,_=self.request('/cloud.js');self.assertEqual(code,200)
if __name__=='__main__':unittest.main()
