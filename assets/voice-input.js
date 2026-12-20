let activeDictation = null;

function speechNumber(transcript) {
  const text = transcript.normalize('NFKC').replace(/[\s,，]/g, '')
    .replace(/[。！？!?.]$/, '').replace(/(?:美元|美金|元|块钱|块|股|个|人|次|倍)$/, '')
    .replace(/^负/, '-').replace(/^[+$￥]/, '');
  if (/^-?(?:\d+(?:\.\d+)?|\.\d+)$/.test(text)) return text;

  const digits = '零一二三四五六七八九';
  const normalized = text.replace(/[〇两]/g, char => char === '两' ? '二' : '零')
    .replace(/[零一二三四五六七八九]/g, char => digits.indexOf(char));
  const match = normalized.match(/^(-?)([\d十百千万亿]*)(?:[点.]([0-9]+))?$/);
  if (!match || (!match[2] && !match[3])) return null;

  const units = {十:10, 百:100, 千:1000};
  const groups = {万:10000, 亿:100000000};
  let total = 0, section = 0, pending = '';
  for (const char of match[2]) {
    if (/\d/.test(char)) {
      pending += char;
    } else if (units[char]) {
      section += (pending === '' ? 1 : Number(pending)) * units[char];
      pending = '';
    } else {
      section += Number(pending);
      total = char === '亿' ? (total + section) * groups[char] : total + section * groups[char];
      section = 0;
      pending = '';
    }
  }
  return match[1] + (total + section + Number(pending)) + (match[3] ? '.' + match[3] : '');
}

function cancelDictation() {
  if (!activeDictation) return;
  const {recognition, finish} = activeDictation;
  finish();
  recognition.abort();
}

function enableVoiceInputs(root, scope = root) {
  for (const field of scope.querySelectorAll('input:not([type]), input[type="text"], input[type="search"], input[type="number"], textarea')) {
    if (field.readOnly || field.disabled) continue;
    const label = field.closest('label');
    const wrapper = document.createElement('div');
    wrapper.className = 'voice-field';
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'voice-input';
    const icon = document.createElement('span');
    icon.className = 'voice-mic';
    icon.setAttribute('aria-hidden', 'true');
    button.append(icon);
    const name = label?.textContent.trim() || field.placeholder || '当前字段';
    button.title = '语音输入';
    button.setAttribute('aria-label', '语音输入：' + name);
    button.setAttribute('aria-pressed', 'false');
    const status = document.createElement('small');
    status.className = 'voice-input-status';
    status.setAttribute('role', 'status');

    const control = label || field;
    control.before(wrapper);
    wrapper.append(control, button, status);
    bindDictation(button, status, transcript => {
      if (!field.isConnected || !root.open || field.hidden || wrapper.closest('[hidden]')) return;
      let value = transcript;
      if (field.type === 'number') {
        value = speechNumber(transcript);
        if (value === null || !Number.isFinite(Number(value))) {
          throw Error('没听出有效数字，请再说一次。');
        }
      } else if (field.name === 'symbol') {
        value = transcript.normalize('NFKC').replace(/[\s。！？.!?]/g, '');
      }
      if (field.maxLength >= 0) value = value.slice(0, field.maxLength);
      field.value = value;
      field.dispatchEvent(new Event('input', {bubbles:true}));
      field.dispatchEvent(new Event('change', {bubbles:true}));
    });
  }
}

function bindDictation(button, status, onTranscript, wholeCard = false, onPreview) {
  const idleTitle = button.title;
  const caption = button.querySelector?.('[data-dictation-caption]');
  const showError = message => {
    status.dataset.state = 'error';
    status.textContent = message;
  };
  button.addEventListener('click', () => {
    if (activeDictation?.button === button) {
      if (wholeCard) {
        activeDictation.stop();
      } else {
        cancelDictation();
      }
      return;
    }
    cancelDictation();
    status.textContent = '';
    delete status.dataset.state;
    if (window.isSecureContext === false) {
      showError('当前网址无法使用麦克风。请用 HTTPS 网页或本机预览地址打开。');
      return;
    }
    const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!Recognition) {
      showError('当前浏览器不支持网页语音识别。');
      return;
    }
    try {
      const recognition = new Recognition();
      recognition.lang = 'zh-CN';
      recognition.continuous = wholeCard;
      recognition.interimResults = wholeCard && Boolean(onPreview);
      const phrases = [];
      const transcriptFrom = segments => segments.filter(Boolean).join('，');
      const finish = () => {
        if (activeDictation?.recognition !== recognition) return false;
        activeDictation = null;
        button.setAttribute('aria-pressed', 'false');
        button.title = idleTitle;
        if (caption) caption.textContent = '念卡片';
        status.textContent = '';
        delete status.dataset.state;
        return true;
      };
      const deliver = () => {
        if (!finish()) return;
        try {
          const transcript = transcriptFrom(phrases);
          if (!transcript) throw Error('没有识别到内容，请再试一次。');
          onTranscript(transcript);
        } catch (error) {
          showError(error.message);
        }
      };
      let stopping = false;
      activeDictation = {button, recognition, finish, stop(){
        if (stopping) return;
        stopping = true;
        if (caption) caption.textContent = '正在整理…';
        status.textContent = '正在整理卡片内容…';
        try {
          recognition.stop();
        } catch {
          deliver();
        }
      }};
      recognition.onstart = () => {
        if (activeDictation?.recognition !== recognition || stopping) return;
        status.textContent = wholeCard ? '正在听，读完点「结束朗读」。' : '正在听，再点一次可取消。';
      };
      recognition.onresult = event => {
        if (activeDictation?.recognition !== recognition) return;
        const preview = phrases.slice();
        for (let i = event.resultIndex; i < event.results.length; i++) {
          const result = event.results[i];
          const text = result[0].transcript.trim();
          preview[i] = text;
          if (result.isFinal !== false) phrases[i] = text;
        }
        onPreview?.(transcriptFrom(preview));
        if (!wholeCard) deliver();
      };
      recognition.onerror = event => {
        if (!finish()) return;
        const messages = {
          'not-allowed':wholeCard?'浏览器未允许使用麦克风。请在地址栏左侧的网站设置中将麦克风设为「允许」，刷新页面后重试。':'浏览器未允许使用麦克风，请检查地址栏左侧的网站设置。',
          'service-not-allowed':'浏览器的语音识别服务不可用。',
          'audio-capture':'找不到可用的麦克风。',
          'no-speech':'没有听到声音，请再试一次。',
          network:'语音识别网络连接失败，请重试。'
        };
        showError(messages[event.error] || '语音识别失败，请再试一次。');
      };
      recognition.onend = deliver;
      button.setAttribute('aria-pressed', 'true');
      button.title = wholeCard ? '结束朗读' : '取消语音输入';
      if (caption) caption.textContent = '结束朗读';
      status.textContent = '正在连接麦克风…';
      recognition.start();
    } catch {
      if (activeDictation?.button === button) activeDictation.finish();
      showError('无法启动语音输入，请检查浏览器和系统的麦克风权限。');
    }
  });
}
