// Módulo isolado: scripts clássicos permitem abertura por file://.
(function(VL){
'use strict';
const {button,text,rng} = VL.game_utils;
const defaultGame = {title:'Alvo rápido',mount(c){const r=rng(c.s.seed);let hits=0,target=Math.floor(r()*9);const msg=text(c.root,'Acerta 12 alvos!');const grid=document.createElement('div');grid.className='game-grid';c.root.append(grid);const bs=Array.from({length:9},(_,i)=>button(grid,'·',()=>{if(!c.active()||i!==target)return;hits++;if(hits===12){c.finish(1200000+Math.max(0,30000-Math.round(c.now()-c.s.startAt)));return;}target=(target+1+Math.floor(r()*8))%9;paint();}));function paint(){bs.forEach((b,i)=>{b.textContent=i===target?'◎':'·';b.classList.toggle('lit',i===target);});msg.textContent=`Alvos: ${hits}/12`;}paint();return {timeout:()=>hits*100000};}};

VL.alvo = {default:defaultGame};
})(window.VL);
