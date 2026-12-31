// Módulo isolado: scripts clássicos permitem abertura por file://.
(function(VL){
'use strict';
const {questions,rng} = VL.game_utils;
const defaultGame = {title:'Desafio matemático',mount(c){const r=rng(c.s.seed);return questions('',Array.from({length:5},()=>{const a=2+Math.floor(r()*12),b=2+Math.floor(r()*12),v=a*b,k=Math.floor(r()*3),o=[v+2,v-1];o.splice(k,0,v);return [`${a} × ${b}`,o,k];})).mount(c);}};

VL.matematica = {default:defaultGame};
})(window.VL);
