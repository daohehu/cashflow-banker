"""Original bright metallic coin shower. No payment-brand samples."""
from pathlib import Path
import av,numpy as np
rate=44100;rng=np.random.default_rng(101);data=np.zeros(int(rate*.95),np.float32)
for i,start in enumerate([0,.065,.135,.22,.31,.42,.55]):
 t=np.arange(int(rate*.32))/rate
 # Inharmonic high partials and a short contact transient; no low-frequency rumble.
 x=sum(a*np.sin(2*np.pi*f*(1+i*.019)*t)*np.exp(-t/d) for f,a,d in [(2053,.43,.095),(3187,.3,.078),(4829,.19,.048),(6871,.09,.025)])
 x+=rng.normal(0,.18,len(t))*np.exp(-t/.0025)
 x*=np.minimum(1,t/.0012)*(.88-i*.075)
 offset=int(start*rate);data[offset:offset+len(x)]+=x
# Pleasant airy confirmation chime after the cascade.
t=np.arange(int(rate*.35))/rate;offset=int(.56*rate)
x=(np.sin(2*np.pi*2637*t)+.28*np.sin(2*np.pi*5274*t))*np.exp(-t/.085)*np.minimum(1,t/.004)*.2
data[offset:offset+len(x)]+=x;data*=.8/max(abs(data));target=Path(__file__).resolve().parents[1]/'assets/coin-bright.mp3'
with av.open(str(target),'w',format='mp3') as out:
 stream=out.add_stream('libmp3lame',rate=rate);stream.bit_rate=128000
 for i in range(0,len(data),4096):
  frame=av.AudioFrame.from_ndarray(data[i:i+4096][None,:],format='fltp',layout='mono');frame.sample_rate=rate
  for packet in stream.encode(frame):out.mux(packet)
 for packet in stream.encode():out.mux(packet)
print('Created original crisp coin MP3',target.stat().st_size)
