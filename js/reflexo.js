// Módulo isolado: scripts clássicos permitem abertura por file://.
(function(VL){
'use strict';
const {button} = VL.game_utils;
const defaultGame = {title:'Reflexo relâmpago',mount(c){let mono=null,armed=false;const b=button(c.root,'Preparar',()=>{if(!c.active())return;if(c.now()<c.s.fireAt)c.finish(0);else if(armed&&mono!==null&&c.now()<=c.s.fireAt+5000)c.finish(10000-Math.min(5000,Math.round(performance.now()-mono)));});b.id='reflex-target';return {tick(){const n=c.now();if(n<c.s.startAt){b.disabled=true;return;}b.disabled=!c.active();if(n<c.s.fireAt){armed=true;b.dataset.phase='wait';b.textContent=n<c.s.startAt+3000?Math.ceil((c.s.startAt+3000-n)/1000):'ESPERA!';}else{if(mono===null)mono=performance.now();b.dataset.phase='go';b.textContent=armed?'AGORA!':'Sinal perdido';b.disabled=!armed||!c.active()||n>c.s.fireAt+5000;}},key(e){if(e.code==='Space'&&!e.repeat){e.preventDefault();b.click();}}};}};

VL.reflexo = {default:defaultGame};
})(window.VL);
