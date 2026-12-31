// Módulo isolado: scripts clássicos permitem abertura por file://.
(function(VL){
'use strict';
const {questions,rng} = VL.game_utils;
const defaultGame = {title:'Palavra secreta',mount(c){const r=rng(c.s.seed);const items=[['Planeta vermelho',['MARTE','TERRA','VÉNUS'],0],['Animal que mia',['CÃO','GATO','PATO'],1],['Estrela do nosso sistema',['LUA','SOL','SÍRIO'],1],['O contrário de escuro',['FRIO','ALTO','CLARO'],2]];const k=Math.floor(r()*items.length);return questions('',items.slice(k).concat(items.slice(0,k))).mount(c);}};

VL.palavra = {default:defaultGame};
})(window.VL);
