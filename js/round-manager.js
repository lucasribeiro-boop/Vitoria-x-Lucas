// Módulo isolado: scripts clássicos permitem abertura por file://.
(function(VL){
'use strict';
const {ROUNDS} = VL.rounds;
class RoundManager{
 constructor(mp){this.mp=mp;this.key='';this.sent=false;}
 mount(root){const m=this.mp,g=m.room?.game;if(!root||g?.status!=='playing'){this.key='';this.view=null;this.area=null;return;}const key=m.code+':'+m.key(g);if(this.key===key&&this.root===root)return;this.key=key;this.root=root;this.sent=false;const s=g.schedule,remoteKey=m.key(g);root.replaceChildren();const title=document.createElement('h2');title.textContent=ROUNDS[g.round-1].title;root.append(title);this.clock=document.createElement('p');root.append(this.clock);const area=document.createElement('div');root.append(area);this.area=area;const active=()=>this.key===key&&!this.sent&&m.online&&m.present('vitoria')&&m.present('lucas')&&!m.room?.results?.[remoteKey]?.[m.role]&&m.now()>=s.startAt&&m.now()<s.deadline;this.active=active;this.finish=async value=>{if(this.sent||!m.online||this.key!==key)return;this.sent=true;try{await m.submit(Math.max(0,Math.round(value)),remoteKey);if(!VL.storage.getItem('mute')){try{const a=new AudioContext(),o=a.createOscillator();o.connect(a.destination);o.frequency.value=660;o.start();o.stop(a.currentTime+.12);o.onended=()=>a.close();}catch{}}}catch(e){this.sent=false;m.notify(e.message);}};this.view=ROUNDS[g.round-1].mount({root:area,s,now:()=>m.now(),active,finish:this.finish});}
 tick(){if(!this.view&&!this.area||!this.key)return;const m=this.mp,g=m.room?.game;if(g?.status!=='playing')return;const s=g.schedule,n=m.now(),result=m.room?.results?.[m.key(g)]?.[m.role];this.clock.textContent=!m.online||!m.present('vitoria')||!m.present('lucas')?'Ligação interrompida — relógio continua':result?`Resultado registado: ${g.round===1?(result.value?10000-result.value+' ms':'Falsa partida'):result.value}`:this.sent?'A enviar…':n<s.startAt?`Começa em ${Math.ceil((s.startAt-n)/1000)}…`:`Tempo: ${Math.max(0,Math.ceil((s.deadline-n)/1000))} s`;this.area.inert=!this.active();this.view?.tick?.();if(n>=s.deadline&&!result&&!this.sent&&m.online&&n<s.deadline+900)this.finish(this.view?.timeout?.()??0);}
 keydown(e){if(this.active?.())this.view?.key?.(e);}
}

VL.round_manager = {RoundManager};
})(window.VL);
