// Módulo isolado: scripts clássicos permitem abertura por file://.
(function(VL){
'use strict';
const {sequence} = VL.game_utils;
const defaultGame = sequence('Sequência de cores',7,['🔴 Vermelho','🔵 Azul','🟢 Verde','🟣 Roxo']);

VL.cores = {default:defaultGame};
})(window.VL);
