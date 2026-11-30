"""One Internet origin for the game, neural audio and password-protected saves."""
import asyncio, base64, collections, hashlib, hmac, json, os, re, secrets, sqlite3, threading, time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlsplit

ROOT = Path(__file__).resolve().parents[1]
DATA = Path(os.environ.get('DATA_DIR', '/tmp/cashflow')); DATA.mkdir(parents=True, exist_ok=True)
DB = DATA / 'saves.sqlite3'
VOICES = {'zh-CN-XiaoxiaoNeural','zh-CN-XiaoyiNeural','zh-CN-YunxiNeural','zh-CN-YunjianNeural','zh-CN-YunxiaNeural','zh-CN-YunyangNeural','zh-TW-HsiaoChenNeural','zh-TW-HsiaoYuNeural','zh-TW-YunJheNeural','zh-CN-liaoning-XiaobeiNeural','zh-CN-shaanxi-XiaoniNeural'}
AUDIO = collections.OrderedDict(); LOCK = threading.Lock(); TTS_SLOTS = threading.BoundedSemaphore(3); ASR_SLOTS = threading.BoundedSemaphore(1)
LIMITS = {}; LIMIT_LOCK = threading.Lock()

def database():
    db = sqlite3.connect(DB, timeout=15)
    db.execute('PRAGMA journal_mode=WAL')
    db.execute('CREATE TABLE IF NOT EXISTS saves(id TEXT PRIMARY KEY,name TEXT NOT NULL,salt BLOB NOT NULL,password BLOB NOT NULL,data TEXT NOT NULL,revision INTEGER NOT NULL,updated INTEGER NOT NULL)')
    return db

def valid_state(s):
    if not isinstance(s, dict) or s.get('version') != 1 or not isinstance(s.get('players'),list) or len(s['players'])>100 or not isinstance(s.get('logs'),list):
        raise ValueError('存档格式不正确')
    # The browser performs detailed financial validation before opening a save.
    json.dumps(s, allow_nan=False)
    return s

def password_hash(password, salt):
    if not isinstance(password,str) or not 8 <= len(password) <= 128: raise ValueError('密码须为 8–128 个字符')
    return hashlib.pbkdf2_hmac('sha256', password.encode(), salt, 310000)

def limited(key, count, seconds):
    now=time.monotonic()
    with LIMIT_LOCK:
        if len(LIMITS)>10000:
            for k in list(LIMITS):
                if now-LIMITS[k][0]>600: del LIMITS[k]
        start,n=LIMITS.get(key,(now,0))
        if now-start>seconds: start,n=now,0
        LIMITS[key]=(start,n+1)
        return n>=count

async def synthesize(text, voice, rate):
    import edge_tts
    parts=[]
    async for chunk in edge_tts.Communicate(text=text,voice=voice,rate=rate).stream():
        if chunk['type']=='audio': parts.append(chunk['data'])
    if not parts: raise RuntimeError('No audio')
    return b''.join(parts)

class Handler(BaseHTTPRequestHandler):
    protocol_version='HTTP/1.1'
    def setup(self):
        super().setup(); self.connection.settimeout(60)
    def log_message(self,fmt,*args):
        # Never log passwords, request bodies or save contents.
        print('%s %s' % (self.command, urlsplit(self.path).path), flush=True)
    def respond(self,status,data,kind='application/json; charset=utf-8'):
        if not isinstance(data,bytes): data=json.dumps(data,ensure_ascii=False,allow_nan=False).encode()
        self.send_response(status); self.send_header('Content-Type',kind); self.send_header('Content-Length',str(len(data)))
        self.send_header('Cache-Control','no-store'); self.send_header('X-Content-Type-Options','nosniff'); self.send_header('Referrer-Policy','no-referrer'); self.send_header('X-Frame-Options','DENY')
        self.end_headers()
        try: self.wfile.write(data)
        except (BrokenPipeError,ConnectionResetError): pass
    def error(self,status,message): self.respond(status,{'error':message})
    def body(self,max_size=5000000):
        length=int(self.headers.get('Content-Length','0'))
        if not 0 < length <= max_size: raise ValueError('请求大小不正确')
        body=json.loads(self.rfile.read(length), parse_constant=lambda _: (_ for _ in ()).throw(ValueError('无效数字')))
        if not isinstance(body,dict): raise ValueError('请求格式不正确')
        return body
    def do_GET(self):
        path=urlsplit(self.path).path
        if path in ('/','/game','/index.html'): return self.respond(200,(ROOT/'index.html').read_bytes(),'text/html; charset=utf-8')
        if path=='/cloud.js': return self.respond(200,(ROOT/'web/cloud.js').read_bytes(),'text/javascript; charset=utf-8')
        if path=='/api/health': return self.respond(200,{'status':'ready','speech_filter':True,'cloud_saves':True})
        if path=='/api/saves':
            with database() as db: rows=db.execute('SELECT id,name,revision,updated FROM saves ORDER BY updated DESC LIMIT 200').fetchall()
            return self.respond(200,{'saves':[dict(zip(('id','name','revision','updated'),r)) for r in rows]})
        self.error(404,'Not found')
    def do_POST(self):
        path=urlsplit(self.path).path
        # No cross-origin writes or CORS. HTTPS terminates at the hosting provider.
        origin=self.headers.get('Origin')
        if origin and urlsplit(origin).netloc != self.headers.get('Host'): return self.error(403,'不允许跨网站请求')
        ip=self.client_address[0]  # Do not trust client-controlled forwarding headers.
        try:
            if path in ('/api/tts','/api/classify-voice'):
                if limited(('audio',ip),120,60): return self.error(429,'请求较多，请稍后再试')
                b=self.body(3000000)
                if path=='/api/classify-voice':
                    raw=base64.b64decode(b.get('audio',''),validate=True)
                    if not 128 <= len(raw) <= 2200000: raise ValueError('音频大小不正确')
                    if not ASR_SLOTS.acquire(False): return self.error(429,'台词正在分析，请稍后重试')
                    try:
                        from audio_filter import classify
                        result=classify(raw)
                    finally: ASR_SLOTS.release()
                    return self.respond(200,result)
                text,voice,rate=b.get('text'),b.get('voice'),b.get('rate','+0%')
                if not isinstance(text,str) or not 1<=len(text.strip())<=500 or voice not in VOICES or rate not in {'-5%','+0%','+3%','+5%'}: raise ValueError('语音参数不正确')
                key=(text,voice,rate)
                with LOCK: audio=AUDIO.get(key)
                if not audio:
                    if not TTS_SLOTS.acquire(False): return self.error(429,'播报繁忙，请重试')
                    try: audio=asyncio.run(asyncio.wait_for(synthesize(text,voice,rate),35))
                    finally: TTS_SLOTS.release()
                    with LOCK:
                        AUDIO[key]=audio
                        while len(AUDIO)>80: AUDIO.popitem(last=False)
                return self.respond(200,audio,'audio/mpeg')
            if not path.startswith('/api/saves'): return self.error(404,'Not found')
            if limited(('save',ip),120,60): return self.error(429,'请求较多，请稍后再试')
            b=self.body(); password=b.get('password')
            if path=='/api/saves':
                if limited(('create',ip),10,3600): return self.error(429,'创建存档过于频繁，请稍后再试')
                name=b.get('name','').strip()
                if not 1<=len(name)<=60: raise ValueError('存档名称须为 1–60 个字符')
                salt=secrets.token_bytes(16); digest=password_hash(password,salt); state=valid_state(b.get('state')); sid=secrets.token_urlsafe(18); now=int(time.time())
                with database() as db: db.execute('INSERT INTO saves VALUES(?,?,?,?,?,?,?)',(sid,name,salt,digest,json.dumps(state,ensure_ascii=False),1,now))
                return self.respond(201,{'id':sid,'name':name,'revision':1,'updated':now})
            match=re.fullmatch(r'/api/saves/([A-Za-z0-9_-]{24})/(open|write)',path)
            if not match: return self.error(404,'存档不存在')
            sid,action=match.groups()
            if action=='open' and limited(('unlock',ip,sid),30,300): return self.error(429,'尝试次数较多，请五分钟后重试')
            with database() as db:
                row=db.execute('SELECT name,salt,password,data,revision,updated FROM saves WHERE id=?',(sid,)).fetchone()
                if not row: return self.error(404,'存档不存在')
                if not hmac.compare_digest(password_hash(password,row[1]),row[2]): return self.error(403,'密码不正确')
                if action=='open': return self.respond(200,{'id':sid,'name':row[0],'state':json.loads(row[3]),'revision':row[4],'updated':row[5]})
                state=valid_state(b.get('state')); revision=b.get('revision')
                now=int(time.time())
                updated=db.execute('UPDATE saves SET data=?,revision=revision+1,updated=? WHERE id=? AND revision=?',(json.dumps(state,ensure_ascii=False),now,sid,revision)).rowcount
                if not updated: return self.error(409,'另一台电脑已更新此存档。请导出当前进度，再重新加载云存档。')
                return self.respond(200,{'revision':revision+1,'updated':now})
        except (ValueError,TypeError,KeyError,OverflowError): self.error(400,'请求格式不正确，请检查密码和存档数据')
        except Exception as e:
            print('Request failed:',type(e).__name__,flush=True)
            self.error(503,'服务暂不可用，请稍后重试；当前游戏数据仍保留在浏览器')

def main():
    database().close()
    server=ThreadingHTTPServer(('0.0.0.0',int(os.environ.get('PORT','8080'))),Handler)
    print('Cashflow Internet server ready',flush=True); server.serve_forever()
if __name__=='__main__': main()
