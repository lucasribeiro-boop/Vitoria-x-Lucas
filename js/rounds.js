// Módulo isolado: scripts clássicos permitem abertura por file://.
(function(VL){
'use strict';
const reflexo = VL.reflexo.default;
const memoria = VL.memoria.default;
const quiz = VL.quiz.default;
const cores = VL.cores.default;
const alvo = VL.alvo.default;
const matematica = VL.matematica.default;
const palavra = VL.palavra.default;
const labirinto = VL.labirinto.default;
const ritmo = VL.ritmo.default;
const duelo = VL.duelo.default;
const ROUNDS=[reflexo,memoria,quiz,cores,alvo,matematica,palavra,labirinto,ritmo,duelo];
function schedule(round,now,random=Math.random){const startAt=Math.ceil(now+4000);return {startAt,fireAt:startAt+3000+Math.floor(random()*3000),deadline:startAt+(round===1?11000:30000),seed:Math.floor(random()*2147483647)};}
function winner(results){const a=results.vitoria?.value??0,b=results.lucas?.value??0;return a===b?'draw':a>b?'vitoria':'lucas';}

VL.rounds = {ROUNDS,schedule,winner};
})(window.VL);
