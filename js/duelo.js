// Módulo isolado: scripts clássicos permitem abertura por file://.
(function(VL){
'use strict';
const {questions,rng} = VL.game_utils;
const defaultGame = {title:'Duelo final',mount(c){const r=rng(c.s.seed);return questions('',Array.from({length:8},()=>{const a=Math.floor(r()*50),b=Math.floor(r()*50),v=a+b,k=Math.floor(r()*3),o=[v+1,v+3];o.splice(k,0,v);return [`${a} + ${b}`,o,k];})).mount(c);}};

VL.duelo = {default:defaultGame};
})(window.VL);
