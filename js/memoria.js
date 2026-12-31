// Módulo isolado: scripts clássicos permitem abertura por file://.
(function(VL){
'use strict';
const {sequence} = VL.game_utils;
const defaultGame = sequence('Memória neon',5,['★','◆','●','▲']);

VL.memoria = {default:defaultGame};
})(window.VL);
