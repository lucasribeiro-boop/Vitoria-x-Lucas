// Módulo isolado: scripts clássicos permitem abertura por file://.
(function(VL){
'use strict';
const {questions} = VL.game_utils;
const defaultGame = questions('Quiz surpresa',[['Qual é o maior planeta?',['Terra','Júpiter','Marte'],1],['Quantos lados tem um hexágono?',['6','8','5'],0],['Qual é a capital de Portugal?',['Porto','Faro','Lisboa'],2],['Qual animal é mamífero?',['Tubarão','Golfinho','Polvo'],1]]);

VL.quiz = {default:defaultGame};
})(window.VL);
