// Módulo isolado: scripts clássicos permitem abertura por file://.
(function(VL){
'use strict';
const {button,text} = VL.game_utils;
const defaultGame = {title:'Ritmo perfeito',mount(c){let points=0;const used=new Set(),msg=text(c.root,'Toca no pulso luminoso');const b=button(c.root,'PULSO',()=>{if(!c.active())return;const t=c.now()-c.s.startAt-1000,k=Math.round(t/900),err=Math.abs(t-k*900);if(k>=0&&k<16&&!used.has(k)&&err<=250){used.add(k);points+=250-Math.round(err);}});return {tick(){const t=c.now()-c.s.startAt-1000,k=Math.round(t/900);b.classList.toggle('lit',k>=0&&k<16&&Math.abs(t-k*900)<150);msg.textContent=`Pontos de ritmo: ${points}`;if(t>14500&&c.active())c.finish(points);},key(e){if(e.code==='Space'&&!e.repeat){e.preventDefault();b.click();}},timeout:()=>points};}};

VL.ritmo = {default:defaultGame};
})(window.VL);
