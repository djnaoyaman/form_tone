import { regularPolygonPoints, getSolid, solidSVG, flowerSVG } from './geometry.js';

const $ = (s, root = document) => root.querySelector(s);
const $$ = (s, root = document) => [...root.querySelectorAll(s)];
const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const format = n => Number.isInteger(n) ? n.toLocaleString('en-US') : n.toLocaleString('en-US', {maximumFractionDigits: 2});
const clamp = (n, min, max) => Math.min(max, Math.max(min, n));
const themeStyle = getComputedStyle(document.documentElement);
const themeValue = (name, fallback) => themeStyle.getPropertyValue(name).trim() || fallback;
const colors = {root:themeValue('--tone-root','#e84134'), third:themeValue('--tone-third','#a87303'), fifth:themeValue('--tone-fifth','#245edb'), extra:themeValue('--tone-extra','#8053ac')};
const fills = {root:themeValue('--tone-root-fill','#fbe9e6'), third:themeValue('--tone-third-fill','#fff1bf'), fifth:themeValue('--tone-fifth-fill','#e8eefb'), extra:themeValue('--tone-extra-fill','#f0e9f8')};

// A ratio-preserving change of register, not a change of tuning system.
function foldFrequency(f) {
  while (f >= 360) f /= 2;
  while (f < 180) f *= 2;
  return f;
}
function toneGroup(f) {
  const folded = foldFrequency(f);
  return folded === 180 ? 'root' : folded === 225 ? 'third' : folded === 270 ? 'fifth' : 'extra';
}

let audioContext;
let masterGain;
let soundEnabled = false;
let audioPending = false;
let soundGeneration = 0;
let toastTimer;
const voices = new Set();
const soundTimers = new Set();
const animationFrames = new Set();

function toast(message) {
  clearTimeout(toastTimer);
  $('#audio-toast').textContent = message;
  $('#audio-toast').classList.add('visible');
  toastTimer = setTimeout(() => $('#audio-toast').classList.remove('visible'), 2200);
}
function updateSoundButton() {
  $('#sound-toggle').setAttribute('aria-pressed', String(soundEnabled));
  $('#sound-toggle').setAttribute('aria-busy', String(audioPending));
  $('#sound-label').textContent = audioPending ? '準備中' : soundEnabled ? '音 ON' : '音 OFF';
  $('#sound-toggle').setAttribute('aria-label', audioPending ? '音の準備を中止する' : soundEnabled ? 'すべての音を止めてオフにする' : '音をオンにして確認音を鳴らす');
}
function setAudioSession(type) {
  // iOS Web Audio defaults to ambient, which can be muted by the Silent switch.
  // This site explicitly plays sounds on request, so use the media playback route.
  // https://bugs.webkit.org/show_bug.cgi?id=251532#c6
  try {
    if (navigator.audioSession) navigator.audioSession.type = type;
  } catch (_) { /* Optional API; ordinary Web Audio still works without it. */ }
}
function later(callback, delay) {
  const id = setTimeout(() => { soundTimers.delete(id); callback(); }, delay);
  soundTimers.add(id);
  return id;
}
function stopPlayback() {
  soundGeneration++;
  audioPending = false;
  for (const id of soundTimers) clearTimeout(id);
  soundTimers.clear();
  for (const id of animationFrames) cancelAnimationFrame(id);
  animationFrames.clear();
  for (const voice of voices) {
    try {
      const now = audioContext.currentTime;
      voice.gain.gain.cancelScheduledValues(now);
      voice.gain.gain.setTargetAtTime(0, now, .012);
      voice.osc.stop(now + .05);
    } catch (_) { /* already ended */ }
  }
  voices.clear();
  $$('.is-playing').forEach(el => el.classList.remove('is-playing'));
  $('#hero-wave-path').setAttribute('d', 'M0 35H500');
  drawWave($('#wave-432'), 432, 0);
  drawWave($('#wave-440'), 440, 0);
  updateSoundButton();
}
async function unlockAudio() {
  const generation = soundGeneration;
  const AudioClass = window.AudioContext || window.webkitAudioContext;
  if (document.hidden) return false;
  if (!AudioClass) {
    soundEnabled = false;
    updateSoundButton();
    toast('このブラウザは音の再生に対応していません');
    return false;
  }
  let context;
  let timeout;
  audioPending = true;
  updateSoundButton();
  try {
    // Keep both the session selection and resume() inside the original tap/click.
    setAudioSession('playback');
    if (!audioContext || audioContext.state === 'closed') {
      context = audioContext = new AudioClass();
      masterGain = context.createGain();
      masterGain.gain.value = .5;
      masterGain.connect(context.destination);
      context.onstatechange = () => {
        if (context !== audioContext) return;
        // Do not cancel the initial unlock while it is still in progress.
        if (context.state !== 'running' && soundEnabled && !audioPending) {
          stopPlayback();
          soundEnabled = false;
          updateSoundButton();
        }
      };
    } else {
      context = audioContext;
    }
    const resumePromise = context.state === 'running' ? Promise.resolve() : context.resume();
    await Promise.race([
      resumePromise,
      new Promise((_, reject) => { timeout = setTimeout(() => reject(new Error('Audio resume timed out')), 2500); }),
    ]);
    if (generation !== soundGeneration || document.hidden || context !== audioContext) return false;
    if (context.state !== 'running') throw new Error('Audio unavailable');
    soundEnabled = true;
    return true;
  } catch (_) {
    if (generation !== soundGeneration) return false;
    soundEnabled = false;
    // A stalled/closed context must not make every subsequent tap fail as well.
    if (context && context === audioContext) {
      audioContext = undefined;
      masterGain = undefined;
      try { context.close().catch(() => {}); } catch (_) { /* already closed */ }
    }
    setAudioSession('auto');
    toast('音を再生できませんでした。もう一度押してみてください');
    return false;
  } finally {
    clearTimeout(timeout);
    if (generation === soundGeneration) {
      audioPending = false;
      updateSoundButton();
    }
  }
}
function scheduleTone(frequency, start, duration, normalization = 1) {
  const osc = audioContext.createOscillator();
  const gain = audioContext.createGain();
  const level = .16 / Math.sqrt(normalization);
  osc.type = 'sine';
  osc.frequency.setValueAtTime(frequency, start);
  gain.gain.setValueAtTime(0, start);
  gain.gain.linearRampToValueAtTime(level, start + .025);
  gain.gain.setValueAtTime(level, start + Math.max(.03, duration - .18));
  gain.gain.linearRampToValueAtTime(0, start + duration);
  osc.connect(gain);
  gain.connect(masterGain);
  const voice = {osc, gain};
  voices.add(voice);
  osc.onended = () => { voices.delete(voice); osc.disconnect(); gain.disconnect(); };
  osc.start(start);
  osc.stop(start + duration + .03);
}
async function playSound(notes, {duration=1.6, gap=0, elements=[], onNote} = {}) {
  stopPlayback();
  const generation = soundGeneration;
  try {
    if (!await unlockAudio() || generation !== soundGeneration) return false;
    const start = audioContext.currentTime + .025;
    const simultaneous = gap === 0 ? notes.length : 1;
    notes.forEach((frequency, i) => {
      const offset = gap * i;
      scheduleTone(frequency, start + offset, duration, simultaneous);
      later(() => {
        if (elements[i]) markPlaying(elements[i], duration);
        onNote?.(frequency, i);
      }, (offset + .025) * 1000);
    });
    return true;
  } catch (_) {
    if (generation === soundGeneration) {
      stopPlayback();
      soundEnabled = false;
      updateSoundButton();
      toast('音を再生できませんでした。もう一度押してみてください');
    }
    return false;
  }
}
function markPlaying(element, duration) {
  element.classList.remove('is-playing');
  void element.offsetWidth;
  element.classList.add('is-playing');
  later(() => element.classList.remove('is-playing'), duration * 1000);
}
function drawWave(path, frequency, phase, hero=false, envelope=1) {
  const height = hero ? 70 : 90;
  const middle = height / 2;
  const timeWindow = hero ? .016 : .01;
  let d = '';
  for (let x=0; x<=500; x+=2) {
    const edge = hero ? Math.sin(Math.PI * x/500) : 1;
    const y = middle + Math.sin(x/500 * frequency * timeWindow * Math.PI * 2 + phase) * (hero?22:24) * edge * envelope;
    d += `${x===0?'M':'L'}${x.toFixed(1)} ${y.toFixed(2)}`;
  }
  path.setAttribute('d', d);
}
function animateWave(path, frequency, duration=1.6, hero=false) {
  if (reducedMotion) {
    drawWave(path, frequency, 0, hero);
    if (hero) later(() => path.setAttribute('d','M0 35H500'), duration*1000);
    return;
  }
  const start = performance.now();
  let lastId;
  const frame = now => {
    animationFrames.delete(lastId);
    const elapsed = (now - start)/1000;
    if (elapsed >= duration) {
      if (hero) path.setAttribute('d', 'M0 35H500');
      else drawWave(path, frequency, 0);
      return;
    }
    const envelope = hero ? Math.min(1, elapsed*12, (duration-elapsed)*6) : 1;
    drawWave(path, frequency, elapsed*6, hero, envelope);
    lastId = requestAnimationFrame(frame);
    animationFrames.add(lastId);
  };
  lastId = requestAnimationFrame(frame);
  animationFrames.add(lastId);
}
$('#sound-toggle').addEventListener('click', async () => {
  if (soundEnabled || audioPending) {
    turnSoundOff();
    toast('音をオフにしました');
  } else if (await playSound([440], {duration:.6})) {
    toast('音をオンにしました。図形に触れてみてください');
  }
});
function turnSoundOff() {
  stopPlayback();
  soundEnabled = false;
  updateSoundButton();
  setAudioSession('auto');
  if (audioContext && audioContext.state !== 'closed') {
    audioContext.suspend().catch(() => {});
  }
}
document.addEventListener('visibilitychange', () => {
  if (document.hidden) turnSoundOff();
});
window.addEventListener('pagehide', turnSoundOff);

$$('[data-hero-frequency]').forEach(button => {
  button.addEventListener('click', () => {
    const f = Number(button.dataset.heroFrequency);
    $('#hero-freq').textContent = f;
    $('#hero-note').textContent = `${f===180?'三角形':f===360?'四角形':'五角形'}を、音に。`;
    playSound([f], {elements:[button], onNote:() => animateWave($('#hero-wave-path'), f, 1.6, true)});
  });
});

// Equal distribution makes divisibility visible; leftover dots remain visible.
let total = 12;
let divisor = 3;
function renderDivision() {
  const quotient = Math.floor(total/divisor);
  const remainder = total % divisor;
  $('#dot-board').style.gridTemplateColumns = `repeat(${Math.min(divisor,3)}, minmax(0,1fr))`;
  $('#dot-board').classList.toggle('many', total > 20);
  $('#dot-board').innerHTML = Array.from({length:divisor}, (_, i) => `<div class="dot-pile" data-person="${i+1}人目" aria-label="${i+1}人目に${quotient}個">${Array.from({length:quotient}, (_, j) => `<span class="dot" style="animation-delay:${Math.min(j*.012,.18)}s" aria-hidden="true"></span>`).join('')}</div>`).join('');
  $('#dot-board').setAttribute('aria-label', `${total}個を${divisor}人に分けると、ひとり${quotient}個、あまり${remainder}個`);
  $('#remainder').innerHTML = remainder ? `${Array.from({length:remainder}, () => '<span class="dot" aria-hidden="true"></span>').join('')}<span>あまり ${remainder}こ</span>` : '<span>ぜんぶ、分けられました。</span>';
  $('#division-equation').innerHTML = `${total} ÷ ${divisor} = ${quotient}${remainder ? `<span style="font-size:.9rem;margin-left:10px">あまり ${remainder}</span>` : ''}`;
  $('#division-caption').textContent = remainder ? `ひとり${quotient}こ。${remainder}こ、残りました。` : `ひとり${quotient}こ。ぴったり。`;
  $$('[data-total]').forEach(b => b.setAttribute('aria-pressed', String(Number(b.dataset.total)===total)));
  $$('[data-divisor]').forEach(b => b.setAttribute('aria-pressed', String(Number(b.dataset.divisor)===divisor)));
}
$$('[data-total]').forEach(b => b.addEventListener('click', () => {total=Number(b.dataset.total);renderDivision();}));
$$('[data-divisor]').forEach(b => b.addEventListener('click', () => {divisor=Number(b.dataset.divisor);renderDivision();}));

let mode='polygon';
let polygonCount=3;
let flowerCount=1;
let currentRawFrequency=180;
let currentShapeName='三角形';
const polygonNames = {3:'三角形',4:'四角形',5:'五角形',6:'六角形',7:'七角形',8:'八角形',9:'九角形'};
function polygonSVG(n, small=false) {
  const points=regularPolygonPoints(n,180,140,100);
  const vertices=points.split(' ').map(p=>p.split(',').map(Number));
  const group=toneGroup((n-2)*180);
  const triangles=small ? '' : vertices.slice(2,-1).map(p=>`<path d="M${vertices[0][0]} ${vertices[0][1]}L${p[0]} ${p[1]}" stroke="${colors[group]}" stroke-opacity=".35" stroke-width="1.3" stroke-dasharray="5 5"/>`).join('');
  return `<svg viewBox="0 0 360 280" role="img" aria-label="${polygonNames[n]}"><polygon points="${points}" fill="${fills[group]}" stroke="${colors[group]}" stroke-width="${small?7:2.5}" stroke-linejoin="round"/>${triangles}${small?'':vertices.map(p=>`<circle cx="${p[0]}" cy="${p[1]}" r="3.5" fill="${colors[group]}"/>`).join('')}</svg>`;
}
function renderShape() {
  let formula;
  let svg;
  let label;
  let discovery;
  if (mode==='polygon') {
    currentRawFrequency=(polygonCount-2)*180;
    currentShapeName=polygonNames[polygonCount];
    formula=`(${polygonCount} − 2) × 180 = ${format(currentRawFrequency)}`;
    label='内角の合計';
    svg=polygonSVG(polygonCount);
    discovery=polygonCount===9 ? '九角形は180の7倍。高さをそろえると315 Hzになり、長三和音に収まらない音が現れます。' : '角をひとつ増やすたび、180ずつ大きくなります。';
  } else if (mode==='solid') {
    const kind=$('#solid-select').value;
    const solid=getSolid(kind);
    currentRawFrequency=solid.sum;
    currentShapeName=solid.name;
    formula=`${solid.faces}面 × ${(solid.faceSides-2)*180} = ${format(solid.sum)}`;
    label='すべての面の内角の合計';
    svg=solidSVG(kind,Number($('#solid-rotation').value)*Math.PI/180);
    discovery=kind==='dodeca' ? '正十二面体も試すと6,480。高さをそろえると202.5 Hzになり、同じ長三和音には収まりません。' : '数えているのは各面の内角です。面と面の間の角度や、立体角とは異なります。';
  } else {
    currentRawFrequency=flowerCount*360;
    currentShapeName=`${flowerCount}つの円`;
    formula=`${flowerCount} × 360 = ${format(currentRawFrequency)}`;
    label='一周360° × 円の数';
    svg=flowerSVG(flowerCount);
    discovery=flowerCount===7 ? '7つの円では2,520。高さをそろえると315 Hzになり、長三和音とは別の音が加わります。' : '円の一周を360°として数えます。重なり方を変えても、円の数が同じなら合計は同じです。';
  }
  $('#shape-canvas').innerHTML=svg;
  $('#shape-name').textContent=currentShapeName;
  $('#sum-label').textContent=label;
  $('#shape-formula').textContent=formula;
  $('#angle-value').textContent=format(currentRawFrequency);
  $('#lab-discovery').textContent=discovery;
  $('#polygon-count').textContent=polygonCount;
  $('#polygon-range').value=polygonCount;
  $('#flower-count').textContent=flowerCount;
  $('#flower-range').value=flowerCount;
  $('#polygon-minus').disabled=polygonCount===3;
  $('#polygon-plus').disabled=polygonCount===9;
  $('#flower-minus').disabled=flowerCount===1;
  $('#flower-plus').disabled=flowerCount===7;
  updateLabFrequency();
}
function updateLabFrequency() {
  const fold=$('#fold-octave').checked;
  const f=fold ? foldFrequency(currentRawFrequency) : currentRawFrequency;
  $('#play-shape-label').textContent=`${format(f)} Hz を鳴らす`;
  $('#shape-canvas').setAttribute('aria-label', `${currentShapeName}の数字を${format(f)}ヘルツで鳴らす`);
  $('#octave-calculation').textContent=fold && f!==currentRawFrequency ? `${format(currentRawFrequency)} ÷ ${format(currentRawFrequency/f)} = ${format(f)} Hz` : `${format(f)} Hz のまま`;
}
function activateMode(nextMode) {
  mode=nextMode;
  $$('[data-mode]').forEach(b=>{
    const active=b.dataset.mode===mode;
    b.setAttribute('aria-selected',String(active));
    b.tabIndex=active?0:-1;
  });
  ['polygon','solid','flower'].forEach(m=>{$(`#${m}-controls`).hidden=m!==mode;});
  $('#lab-panel').setAttribute('aria-labelledby',`tab-${mode}`);
  renderShape();
}
function playLab() {
  const f=$('#fold-octave').checked?foldFrequency(currentRawFrequency):currentRawFrequency;
  playSound([f],{elements:[$('#shape-canvas')],onNote:()=>markPlaying($('#play-shape'),1.6)});
}
$$('[data-mode]').forEach((b,i,buttons)=>{
  b.addEventListener('click',()=>activateMode(b.dataset.mode));
  b.addEventListener('keydown',event=>{
    const index=event.key==='ArrowRight'?(i+1)%buttons.length:event.key==='ArrowLeft'?(i+buttons.length-1)%buttons.length:event.key==='Home'?0:event.key==='End'?buttons.length-1:null;
    if(index!==null){event.preventDefault();buttons[index].focus();activateMode(buttons[index].dataset.mode);}
  });
});
$('#polygon-range').addEventListener('input',e=>{polygonCount=Number(e.target.value);renderShape();});
$('#flower-range').addEventListener('input',e=>{flowerCount=Number(e.target.value);renderShape();});
['polygon','flower'].forEach(kind=>{
  $(`#${kind}-range`).addEventListener('change',()=>{if(soundEnabled)playLab();});
  ['minus','plus'].forEach(direction=>{
    $(`#${kind}-${direction}`).addEventListener('click',()=>{
      const delta=direction==='minus'?-1:1;
      if(kind==='polygon')polygonCount=clamp(polygonCount+delta,3,9);
      else flowerCount=clamp(flowerCount+delta,1,7);
      renderShape();if(soundEnabled)playLab();
    });
  });
});
$('#solid-select').addEventListener('change',()=>{renderShape();if(soundEnabled)playLab();});
$('#solid-rotation').addEventListener('input',renderShape);
$('#fold-octave').addEventListener('change',updateLabFrequency);
$('#play-shape').addEventListener('click',playLab);
$('#shape-canvas').addEventListener('click',playLab);

function createHarmonics() {
  $('#harmonic-keys').innerHTML=Array.from({length:6},(_,i)=>{
    const raw=180*(i+1),folded=foldFrequency(raw),group=toneGroup(raw);
    return `<button class="harmonic-key" data-harmonic="${i}" style="--tone-color:${colors[group]};--tone-bg:${fills[group]};color:${colors[group]}" aria-label="${polygonNames[i+3]}、${raw}の数字を高さをそろえて${folded}ヘルツで聴く">${polygonSVG(i+3,true)}<span class="raw-hz">${format(raw)}</span><small>180 × ${i+1}</small><span class="key-reduced">${folded} Hz</span></button>`;
  }).join('');
  $$('[data-harmonic]').forEach(b=>b.addEventListener('click',()=>playSound([foldFrequency(180*(Number(b.dataset.harmonic)+1))],{duration:1.2,elements:[b]})));
}
$('#play-series').addEventListener('click',()=>{
  const keys=$$('[data-harmonic]');
  playSound([180,180,270,180,225,270],{duration:.48,gap:.63,elements:keys,onNote:(_,i)=>{if(i===0)markPlaying($('#play-series'),3.7);}});
});
$('#play-chord').addEventListener('click',()=>{
  playSound([180,225,270],{duration:2.5,onNote:(_,i)=>{if(i===0)markPlaying($('#play-chord'),2.5);}});
});
$('#add-ninth').addEventListener('click',()=>{
  $('#ninth-extra').hidden=false;
  $('#ninth-result').textContent='315 Hz。三和音とは、別の音が出てきました。';
  $('#add-ninth').textContent='九角形の音をもう一度';
  $('#add-ninth').setAttribute('aria-expanded','true');
  playSound([315],{duration:1.5,elements:[$('#add-ninth')]});
});
$('#add-ninth').setAttribute('aria-controls','ninth-extra');
$('#add-ninth').setAttribute('aria-expanded','false');
$('#play-seventh').addEventListener('click',()=>playSound([180,225,270,315],{duration:2.5,onNote:(_,i)=>{if(i===0)markPlaying($('#play-seventh'),2.5);}}));

$$('[data-tuning]').forEach(b=>b.addEventListener('click',()=>{
  const f=Number(b.dataset.tuning);
  playSound([f],{duration:2,elements:[b],onNote:()=>animateWave($(`#wave-${f}`),f,2)});
}));
$('#compare-tones').addEventListener('click',()=>{
  playSound([432,440,432,440],{duration:1.5,gap:1.8,elements:[$('[data-tuning="432"]'),$('[data-tuning="440"]'),$('[data-tuning="432"]'),$('[data-tuning="440"]')],onNote:(f,i)=>{
    animateWave($(`#wave-${f}`),f,1.5);
    if(i===0)markPlaying($('#compare-tones'),6.9);
  }});
});

$$('[data-unit]').forEach(b=>b.addEventListener('click',()=>{
  const mi=b.dataset.unit==='mi';
  $('#moon-value').textContent=(mi?3474.8/1.609344:3474.8).toLocaleString('en-US',{minimumFractionDigits:1,maximumFractionDigits:1});
  $('#moon-unit').textContent=mi?'mi':'km';
  $('#moon-caption').textContent=mi?'動画の「2160」は、近い概数です。':'同じ月を、キロメートルで測りました。';
  $$('[data-unit]').forEach(button=>button.setAttribute('aria-pressed',String(button===b)));
}));

// Relationships are explicitly typed; a numerical resemblance is not a causal claim.
const kinds={calculation:{label:'計算',color:themeValue('--tone-root','#245edb')},convention:{label:'数え方・慣習',color:themeValue('--tone-third','#347d63')},approximation:{label:'近似',color:themeValue('--tone-fifth','#aa7800')},interpretation:{label:'動画の解釈',color:themeValue('--tone-extra','#9158a8')}};
const connections={
  '12':[
    {number:'60',label:'5倍にする',kind:'calculation',title:'12を、5つ集める。',equation:'12 × 5 = 60',body:'指の節を数える12と、もう片方の手の5本。この数え方は60進法の起源についての一説です。計算の正しさと、起源の確かさは分けて見ています。',note:'歴史の出典はSt Andrews大学の解説。'},
    {number:'360',label:'円の一周',kind:'convention',title:'円を360に分ける。',equation:'12 × 30 = 360',body:'一周を360度で測ることは、角度を表す約束です。12等分なら一つは30度。ラジアンなら、一周は2πと表します。',note:'同じ円でも、単位が変わると数字が変わります。'},
    {number:'144',label:'12の二乗',kind:'calculation',title:'12と12を、かける。',equation:'12 × 12 = 144',body:'144は12の二乗。さらに1000倍すれば144,000になります。ここから動画は暦や宗教の数へと連想を広げます。',note:'この掛け算だけで、異なる文化の由来が同じだとは言えません。'},
    {number:'12',label:'月・宮・ダース',kind:'convention',title:'身近な12を集める。',equation:'12か月 / 12宮 / 1ダース',body:'1年の12か月、黄道12宮、12個で1ダース。動画が最初に見せる、暮らしや文化の中の反復です。それぞれの歴史を調べる入り口にもなります。',note:'同じ数字でも、選ばれた理由は個別に確かめられます。'}
  ],
  '60':[
    {number:'3,600',label:'1時間の秒',kind:'calculation',title:'分と秒を、重ねる。',equation:'60 × 60 = 3,600',body:'1時間は60分、1分は60秒。1時間を秒にすると3,600。どの単位を選ぶかで、時間に現れる数が変わります。',note:'ここで扱うのは通常の時間単位の換算です。'},
    {number:'360',label:'6倍にする',kind:'calculation',title:'60が、6つで一周。',equation:'60 × 6 = 360',body:'360度を6等分すると60度。円と時間の両方に60の倍数が見えます。度も分も秒も、人が数量を表すために選んだ単位です。',note:'角度の「分・秒」と時間の「分・秒」は別の量です。'},
    {number:'432',label:'25,920 ÷ 60',kind:'calculation',title:'動画の大周期を、60で割る。',equation:'25,920 ÷ 60 = 432',body:'計算は432になります。一方、25,920年そのものは、歳差の固定的な精密値としては扱えません。NASAは歳差の周期を約26,000年と説明しています。',note:'出典はNASA Reference Systems。'},
    {number:'12',label:'60を5等分',kind:'calculation',title:'12にも、戻ってくる。',equation:'60 ÷ 5 = 12',body:'60は2・3・4・5・6など多くの数で割り切れます。数えるだけでなく、分けるときにも便利な数です。',note:'上の「わける」の実験で、人数を変えて確かめられます。'}
  ],
  '432':[
    {number:'86,400',label:'1日の秒数',kind:'calculation',title:'1日の中に、432。',equation:'432 × 200 = 86,400',body:'24時間×60分×60秒で、1日は86,400秒。432が現れるのは、時間を「秒」で表したときの数の関係です。',note:'昼と夜が常に43,200秒ずつになるわけではありません。'},
    {number:'2,160',label:'5倍にする',kind:'calculation',title:'立方体の数へ、つながる。',equation:'432 × 5 = 2,160',body:'立方体には四角形の面が6つ。各面の内角の合計360度を6倍すると2,160度です。432からも掛け算で到達します。',note:'これは全ての面の内角を足した値。立体角ではありません。'},
    {number:'864',label:'2倍にする',kind:'calculation',title:'音をひとつ、上へ。',equation:'432 × 2 = 864',body:'周波数を2倍にすると、音は1オクターブ高くなります。216・432・864は、この倍化でつながる数です。',note:'音程の関係は、基準が432以外でも同じように成り立ちます。'},
    {number:'27',label:'4回、倍にする',kind:'calculation',title:'27から、4回の倍化。',equation:'27 × 2⁴ = 432',body:'27・54・108・216・432。動画がピタゴラスの数と結びつけて紹介する系列です。倍化の規則は計算で確かめられます。',note:'この系列から、古代のA4＝432 Hzを証明することはできません。'}
  ],
  '2160':[
    {number:'6 × 360',label:'立方体',kind:'calculation',title:'6つの面を、全部足す。',equation:'6 × 360 = 2,160',body:'立方体の四角い面は、一つの面の内角和が360度。それが6面で2,160度。音に割り当てて高さをそろえると270 Hzです。',note:'上の図形の実験で「立体」を選ぶと確かめられます。'},
    {number:'2,159.1',label:'月の直径 mi',kind:'approximation',title:'月の数字は、近い概数。',equation:'3,474.8 km ≈ 2,159.1 mi',body:'NASAの平均半径から計算すると、月の直径は約2,159.1マイル。動画の2,160マイルとは近いものの、ぴったり同じ値ではありません。',note:'マイルという単位を選ぶことも、この符合の一部です。'},
    {number:'25,920',label:'大周期の12分の1',kind:'approximation',title:'空の周期を、12で分ける。',equation:'25,920 ÷ 12 = 2,160',body:'動画は25,920年を大周期として12分割します。天文学の歳差は約26,000年。25,920という数や古代マヤとの結びつけは、精密測定値と分けて扱っています。',note:'出典はNASA Reference Systems。'},
    {number:'432',label:'5で割る',kind:'calculation',title:'いろいろ割ると、図形がいる。',equation:'2,160 ÷ 5 = 432',body:'2で割れば1,080、3なら720、4なら540、5なら432、6なら360。選ばれた図形の角度の数が、この割り算の中に並びます。',note:'各数値がどこで定義されたかにも注目してみてください。'}
  ],
  '144000':[
    {number:'400 × 360',label:'マヤの暦',kind:'convention',title:'1バクトゥンを、日で数える。',equation:'400 × 360 = 144,000 日',body:'マヤの長期暦では、1トゥンが360日、1カトゥンが20トゥン、1バクトゥンが20カトゥン。合わせると144,000日です。',note:'スミソニアン博物館の教材で確認できます。'},
    {number:'12²',label:'1000倍にする',kind:'calculation',title:'12の二乗、その1000倍。',equation:'12 × 12 × 1,000 = 144,000',body:'数の分解として、144,000は12の二乗の1000倍です。これが別の文化で同じ数を選んだ理由かどうかは、歴史的な資料で確かめる必要があります。',note:'計算上の関係と、文化の成立過程は別々に見られます。'},
    {number:'144,000',label:'聖書・建築の象徴',kind:'interpretation',title:'数に意味を見つける。',equation:'数字の反復と、象徴の解釈',body:'動画は聖書、大ピラミッドの外装石、フリーメイソンやドル紙幣の図像までを結びつけます。外装石の枚数などは、このサイトでは未検証の主張として扱っています。',note:'ここは動画の象徴解釈。科学的な因果関係を示す線ではありません。'},
    {number:'432,000',label:'ユガとの符合',kind:'interpretation',title:'大きな時間の、物語。',equation:'144,000 × 3 = 432,000',body:'動画ではインドのユガの時間表現にも432系の数を見つけます。掛け算の一致は確かめられますが、暦や神話を宇宙の設計に結びつけるのは作品の解釈です。',note:'水瓶座の時代や意識の飛躍の話も、動画の思想として紹介しています。'}
  ]
};
let selectedHub='432';
function selectConnection(index) {
  const item=connections[selectedHub][index];
  const kind=kinds[item.kind];
  $('#relation-type').textContent=kind.label;
  $('#relation-type').style.color=kind.color;
  $('#connection-title').textContent=item.title;
  $('#connection-equation').textContent=item.equation;
  $('#connection-body').textContent=item.body;
  $('#connection-note').textContent=item.note;
  $$('.map-node').forEach((node,i)=>node.setAttribute('aria-pressed',String(i===index)));
}
function renderMap() {
  $('#map-center-value').textContent=Number(selectedHub).toLocaleString('en-US');
  $('#map-nodes').innerHTML=connections[selectedHub].map((item,i)=>`<button class="map-node" data-connection="${i}" aria-pressed="${i===0}" style="--kind-color:${kinds[item.kind].color}" aria-label="${item.label}、${item.number}のつながりを読む"><strong>${item.number}</strong><small>${item.label}</small><i class="node-kind" aria-hidden="true"></i></button>`).join('');
  $$('[data-connection]').forEach(b=>b.addEventListener('click',()=>selectConnection(Number(b.dataset.connection))));
  $$('[data-hub]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.hub===selectedHub)));
  selectConnection(0);
}
$$('[data-hub]').forEach(b=>b.addEventListener('click',()=>{selectedHub=b.dataset.hub;renderMap();}));

let factor=216;
function renderFactor() {
  let n=factor;
  const steps=[];
  while(n>=10) {
    const digits=String(n).split('').map(Number);
    const sum=digits.reduce((a,b)=>a+b,0);
    steps.push(`${digits.join(' + ')} = ${sum}`);
    n=sum;
  }
  $('#factor-equation').innerHTML=`<strong>${factor}</strong><span>${steps.join('<br>')||'9'}</span>`;
  $('#factor-equation').setAttribute('aria-label',`${factor}。${steps.join('。')}`);
  $('#factor-minus').disabled=factor<=9;
  $('#factor-plus').disabled=factor>=999;
}
$('#factor-minus').addEventListener('click',()=>{factor=clamp(factor-9,9,999);renderFactor();});
$('#factor-plus').addEventListener('click',()=>{factor=clamp(factor+9,9,999);renderFactor();});
$('#factor-reset').addEventListener('click',()=>{factor=216;renderFactor();});

$$('.mobile-menu a').forEach(a=>a.addEventListener('click',()=>{$('.mobile-menu').open=false;}));
document.addEventListener('click',event=>{const menu=$('.mobile-menu');if(menu.open&&!menu.contains(event.target))menu.open=false;});
document.addEventListener('keydown',event=>{if(event.key==='Escape'){const menu=$('.mobile-menu');if(menu.open){menu.open=false;$('summary',menu).focus();}stopPlayback();}});

// Footnote anchors open their containing disclosure before scrolling.
$$('a[href^="#ref-"]').forEach(link=>link.addEventListener('click',event=>{
  const target=$(link.getAttribute('href'));
  if(!target)return;
  event.preventDefault();
  let ancestor=target.parentElement;
  while(ancestor){if(ancestor.tagName==='DETAILS')ancestor.open=true;ancestor=ancestor.parentElement;}
  requestAnimationFrame(()=>{
    target.scrollIntoView({behavior:reducedMotion?'instant':'smooth',block:'center'});
    target.setAttribute('tabindex','-1');target.focus({preventScroll:true});
    history.replaceState(null,'',link.getAttribute('href'));
  });
}));
function updateProgress() {
  const range=document.documentElement.scrollHeight-window.innerHeight;
  $('#reading-progress').style.width=`${range>0?Math.min(100,window.scrollY/range*100):0}%`;
}
window.addEventListener('scroll',updateProgress,{passive:true});
window.addEventListener('resize',updateProgress);
const navObserver=new IntersectionObserver(entries=>{
  for(const entry of entries){if(entry.isIntersecting){$$('.desktop-nav a').forEach(a=>a.classList.toggle('active',a.hash===`#${entry.target.id}`));}}
},{rootMargin:'-15% 0px -60% 0px'});
$$('#divide,#shape,#tuning,#connections').forEach(section=>navObserver.observe(section));

renderDivision();
renderShape();
createHarmonics();
drawWave($('#wave-432'),432,0);
drawWave($('#wave-440'),440,0);
renderMap();
renderFactor();
updateSoundButton();
updateProgress();

// Reopening a direct footnote URL reveals its parent disclosure as well.
if(location.hash.startsWith('#ref-')){
  const target=$(location.hash);
  if(target){$('.references').open=true;requestAnimationFrame(()=>target.scrollIntoView({block:'center'}));}
}
