// Shared scene music and short interface sound effects. Music is a streamed
// HTMLAudioElement; Web Audio provides fades and volume (including iOS).
let audioContext;
function context() {
  audioContext ||= new (window.AudioContext || window.webkitAudioContext)();
  return audioContext;
}
export function resumeAudio() {
  try { return context().resume(); } catch { return Promise.resolve(); }
}
export function playTone(highest, enabled = true) {
  if (!enabled) return;
  try {
    const ctx = context();
    ctx.resume().catch(()=>{});
    const notes = highest === 6 ? [261.63,329.63,392,523.25,659.25] : [261.63,329.63,392];
    notes.forEach((frequency,i) => {
      const osc = ctx.createOscillator(); const gain = ctx.createGain();
      osc.type = 'sine'; osc.frequency.value = frequency;
      gain.gain.setValueAtTime(0,ctx.currentTime + i * .12);
      gain.gain.linearRampToValueAtTime(.08,ctx.currentTime + i * .12 + .02);
      gain.gain.exponentialRampToValueAtTime(.001,ctx.currentTime + i * .12 + .7);
      osc.connect(gain); gain.connect(ctx.destination);
      osc.start(ctx.currentTime + i * .12); osc.stop(ctx.currentTime + i * .12 + .8);
      osc.onended=()=>{osc.disconnect();gain.disconnect();};
    });
  } catch {}
}

export const MUSIC_KEY='gachamu-background-music';
export const MUSIC_VOLUME_KEY='gachamu-music-volume';
export const OPENING_MUSIC='assets/music/starting_page.mp3';
const MUSIC_CHANGE='yesterstellar:music-change';
const clamp=value=>Math.max(0,Math.min(1,value));
export function getMusicEnabled() {
  try { return localStorage.getItem(MUSIC_KEY)!=='0'; } catch { return true; }
}
export function getMusicVolume() {
  try {
    const stored=localStorage.getItem(MUSIC_VOLUME_KEY),value=Number(stored);
    return stored!==null && Number.isFinite(value) ? clamp(value) : .32;
  } catch { return .32; }
}
export function setMusicEnabled(enabled) {
  try { localStorage.setItem(MUSIC_KEY,enabled?'1':'0'); } catch {}
  window.dispatchEvent(new Event(MUSIC_CHANGE));
}
export function setMusicVolume(value) {
  const volume=Number(value);
  if(!Number.isFinite(volume))return;
  try { localStorage.setItem(MUSIC_VOLUME_KEY,String(clamp(volume))); } catch {}
  window.dispatchEvent(new Event(MUSIC_CHANGE));
}

export class BackgroundMusic {
  constructor({src,volume=.32,fade=700,id='scene-music'}) {
    this.volume=clamp(volume);this.fade=fade;this.wanted=false;this.away=false;
    this.revision=0;this.timer=0;this.destroyed=false;this.attempt=0;
    this.resumeRequested=false;this.unlockInstalled=true;
    this.audio=document.createElement('audio');
    this.audio.id=id;this.audio.preload='metadata';this.audio.loop=true;
    this.audio.setAttribute('playsinline','');this.audio.setAttribute('aria-hidden','true');
    this.audio.hidden=true;this.audio.src=src;this.audio.dataset.state='idle';
    document.body.append(this.audio);
    this.gain=null;this.media=null;
    this.unlock=event=>{if(event.isTrusted&&this.canPlay())this.play();};
    this.visibility=()=>{
      if(document.hidden){this.revision++;clearTimeout(this.timer);this.ramp(0,0);this.audio.pause();this.audio.dataset.state='paused';}
      else {if(this.wanted)this.fadeInOnResume();else this.sync();}
    };
    this.hide=()=>{this.away=true;this.sync({immediate:true});};
    this.show=()=>{this.away=false;if(this.wanted)this.fadeInOnResume();else this.sync();};
    for(const type of ['pointerdown','keydown','touchend'])window.addEventListener(type,this.unlock,{capture:true,passive:true});
    document.addEventListener('visibilitychange',this.visibility);
    window.addEventListener('pagehide',this.hide);window.addEventListener('pageshow',this.show);
    this.audio.addEventListener('error',this.error);
    this.fadeEnd=()=>{
      if(!this.wanted && !this.away && this.audio.dataset.state==='fading' && (!this.gain || this.gain.gain.value<.002)){
        this.audio.pause();this.audio.dataset.state='paused';
      }
    };
    this.audio.addEventListener('timeupdate',this.fadeEnd);
  }
  canPlay(){return !this.destroyed&&this.wanted&&!this.away&&!document.hidden;}
  ensureGain(){
    if(this.gain)return context();
    const ctx=context();this.gain=ctx.createGain();this.gain.gain.value=0;
    this.media=ctx.createMediaElementSource(this.audio);this.media.connect(this.gain);this.gain.connect(ctx.destination);
    return ctx;
  }
  ramp(value,milliseconds){
    if(!this.gain)return;
    const ctx=context(),param=this.gain.gain,now=ctx.currentTime;
    if(param.cancelAndHoldAtTime)param.cancelAndHoldAtTime(now);
    else {const old=param.value;param.cancelScheduledValues(now);param.setValueAtTime(old,now);}
    param.linearRampToValueAtTime(clamp(value),now+Math.max(0,milliseconds)/1000);
  }
  play({resume=false}={}){
    if(!this.canPlay())return;
    clearTimeout(this.timer);const revision=this.revision,attempt=++this.attempt;
    try{
      const ctx=this.ensureGain();
      this.audio.preload='auto';
      const resumed=ctx.state==='running'?Promise.resolve():ctx.resume();
      // Keep play() in the same trusted event turn; do not await resume first.
      const played=this.audio.paused?this.audio.play():Promise.resolve();
      this.audio.dataset.state='loading';
      Promise.all([resumed,played]).then(()=>{
        if(this.destroyed||revision!==this.revision)return;
        if(!this.canPlay()){this.audio.pause();this.ramp(0,0);return;}
        this.ramp(resume?0:this.volume,resume?0:this.fade);
        if(resume)requestAnimationFrame(()=>{if(this.canPlay()&&revision===this.revision)this.ramp(this.volume,this.fade);});
        this.audio.dataset.state='playing';this.resumeRequested=false;
      }).catch(error=>{
        if(attempt!==this.attempt||!this.canPlay())return;
        this.audio.dataset.state=error?.name==='NotAllowedError'?'blocked':error?.name==='AbortError'?'paused':'error';
      });
    }catch{this.audio.dataset.state='error';}
  }
  fadeInOnResume(){
    if(!this.canPlay())return;
    this.revision++;this.resumeRequested=true;this.play({resume:true});
  }
  sync({immediate=false}={}){
    clearTimeout(this.timer);
    if(this.canPlay()){this.revision++;this.play();return;}
    this.revision++;
    this.ramp(0,immediate?0:this.fade);
    if(immediate||this.audio.paused||audioContext?.state!=='running'){
      this.audio.pause();this.audio.dataset.state='paused';
    }else{
      const revision=this.revision;this.audio.dataset.state='fading';
      this.timer=setTimeout(()=>{
        if(revision===this.revision&&!this.canPlay()){this.audio.pause();this.audio.dataset.state='paused';}
      },this.fade+35);
    }
  }
  setActive(active){
    if(this.destroyed)return;
    const next=Boolean(active);if(this.wanted===next)return;
    this.wanted=next;this.revision++;this.resumeRequested=false;this.sync();
  }
  setVolume(volume){this.volume=clamp(volume);if(this.canPlay()&&!this.audio.paused)this.ramp(this.volume,180);}
  destroy(){
    this.wanted=false;this.away=true;this.revision++;clearTimeout(this.timer);this.ramp(0,0);this.audio.pause();this.destroyed=true;
    for(const type of ['pointerdown','keydown','touchend'])window.removeEventListener(type,this.unlock,true);
    document.removeEventListener('visibilitychange',this.visibility);
    window.removeEventListener('pagehide',this.hide);window.removeEventListener('pageshow',this.show);
    this.audio.removeEventListener('error',this.error);this.media?.disconnect();this.gain?.disconnect();
    this.audio.removeAttribute('src');this.audio.load();this.audio.remove();
  }
}
export function installOpeningMusic(opening) {
  if(!opening)return()=>{};
  const root=document.documentElement;
  const music=new BackgroundMusic({src:OPENING_MUSIC,volume:getMusicVolume(),fade:700,id:'opening-music'});
  let wasOpening=false;
  const sync=()=>{
    const opening=root.dataset.screen==='opening' && root.classList.contains('page-ready') && !root.classList.contains('is-entering');
    if(opening && !wasOpening){
      music.audio.currentTime=0;
      music.revision++;
    }
    wasOpening=opening;
    music.setVolume(getMusicVolume());
    music.setActive(opening && getMusicEnabled());
  };
  const observer=new MutationObserver(sync);
  observer.observe(root,{attributes:true,attributeFilter:['data-screen','class']});
  window.addEventListener(MUSIC_CHANGE,sync);
  const storage=event=>{if([MUSIC_KEY,MUSIC_VOLUME_KEY,null].includes(event.key))sync();};
  window.addEventListener('storage',storage);
  sync();
  return()=>{observer.disconnect();window.removeEventListener(MUSIC_CHANGE,sync);window.removeEventListener('storage',storage);music.destroy();};
}
