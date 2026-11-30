"""Local speech/non-lexical vocalization filter. No topic or character allowlist."""
import base64, hashlib, io, json, re, threading, os
from pathlib import Path
import numpy as np
import av
from faster_whisper import WhisperModel
MODEL=None; MODEL_LOCK=threading.Lock(); CACHE={}; CACHE_PATH=Path(os.environ.get('DATA_DIR','/tmp/cashflow')) / 'speech-filter-cache.json'
try:CACHE=json.loads(CACHE_PATH.read_text())
except (OSError,ValueError):pass
FILLERS=re.compile(r'^[啊阿哈哼呵呃唔哦嗷嗯嘿哎呀噢喔咦咳吼哇哟呜嗨额诶嘶呼喂]+$')
def decision(text,segments,duration):
    words=re.sub(r'[^\u3400-\u9fffA-Za-z]','',text)
    # Preserve any meaningful spoken content, even insults, threats, jokes or mixed laughter.
    pure=not words or bool(FILLERS.fullmatch(words))
    confidence=sum(s['logprob'] for s in segments)/max(1,len(segments))
    no_speech=max([s['no_speech'] for s in segments] or [1])
    uncertain=not pure and len(words)<=5 and (confidence<-.75 or no_speech>.2)
    return {'has_words':not pure,'text':text.strip(),'kind':'nonlexical' if pure else 'uncertain' if uncertain else 'speech','duration':round(duration,2)}
def decode(data):
    chunks=[];resampler=av.AudioResampler(format='fltp',layout='mono',rate=16000)
    with av.open(io.BytesIO(data)) as container:
        for frame in container.decode(audio=0):
            for converted in resampler.resample(frame):
                chunks.append(converted.to_ndarray().reshape(-1))
                if sum(c.size for c in chunks)>16000*45:raise ValueError('Clip is too long')
        for converted in resampler.resample(None):chunks.append(converted.to_ndarray().reshape(-1))
    if not chunks:raise ValueError('No audio')
    return np.concatenate(chunks).astype(np.float32)
def classify(data):
    global MODEL
    key=hashlib.sha256(data).hexdigest()
    with MODEL_LOCK:
        if key in CACHE:
            cached=CACHE[key]
            if cached.get('kind')=='uncertain':cached['has_words']=True
            return cached
        if MODEL is None:MODEL=WhisperModel(os.environ.get('WHISPER_MODEL', str(Path(__file__).with_name('speech-filter-model'))),device='cpu',compute_type='int8',cpu_threads=4)
        try:audio=decode(data)
        except ValueError as error:
            if str(error)=='Clip is too long':raise
            result={'has_words':False,'text':'','kind':'nonlexical','duration':0}
            CACHE[key]=result
            return result
        if len(audio)>16000*45:raise ValueError('Clip is too long')
        segments,info=MODEL.transcribe(audio,language='zh',beam_size=3,condition_on_previous_text=False,no_speech_threshold=.55)
        segments=list(segments);result=decision(''.join(s.text for s in segments),[{'logprob':s.avg_logprob,'no_speech':s.no_speech_prob} for s in segments],info.duration)
        CACHE[key]=result
        try:CACHE_PATH.write_text(json.dumps(CACHE,ensure_ascii=False))
        except OSError:pass
        return result
