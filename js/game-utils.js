// Módulo isolado: scripts clássicos permitem abertura por file://.
(function(VL){
'use strict';
// Contrato: mount(ctx) devolve tick opcional. finish(value) envia uma tentativa; maior valor vence.
function rng(seed){return ()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};}
function button(root,label,fn){const b=document.createElement('button');b.textContent=label;b.onclick=fn;root.append(b);return b;}
function text(root,value){const p=document.createElement('p');p.textContent=value;root.append(p);return p;}
function questions(title,items){return {title,mount(c){let i=0,correct=0;function show(){c.root.replaceChildren();if(i===items.length){c.finish(correct*100000+Math.max(0,30000-Math.round(c.now()-c.s.startAt)));return;}const [q,options,answer]=items[i];text(c.root,`${i+1}/${items.length} — ${q}`);options.forEach((o,j)=>button(c.root,o,()=>{if(!c.active())return;correct+=Number(j===answer);i++;show();}));}show();return {timeout:()=>correct*100000};}};}
function sequence(title,length,labels){return {title,mount(c){const random=rng(c.s.seed),seq=Array.from({length},()=>Math.floor(random()*labels.length));let i=0;const msg=text(c.root,'Memoriza a sequência');const pad=document.createElement('div');c.root.append(pad);labels.forEach((l,j)=>button(pad,l,()=>{if(!c.active()||c.now()<c.s.startAt+length*850)return;if(j!==seq[i]){c.finish(i*100000);return;}i++;if(i===length)c.finish(i*100000+Math.max(0,30000-Math.round(c.now()-c.s.startAt)));}));return {tick(){const k=Math.floor((c.now()-c.s.startAt)/850);msg.textContent=k<0?'Prepara-te':k<length?labels[seq[k]]:`Repete: ${i}/${length}`;pad.hidden=k<length;}};}};}

VL.game_utils = {rng,button,text,questions,sequence};
})(window.VL);
