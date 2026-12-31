// Módulo isolado: scripts clássicos permitem abertura por file://.
(function(VL){
'use strict';
const {button,text} = VL.game_utils;
const defaultGame = {title:'Labirinto digital',mount(c){const map=['.....','####.','.....','.####','.....'];let x=0,y=0,moves=0;const board=text(c.root,'');board.className='maze';function paint(){board.textContent=map.map((row,j)=>[...row].map((v,i)=>i===x&&j===y?'🟣':i===4&&j===4?'🏁':v==='#'?'⬛':'⬜').join('')).join('\n');}function move(dx,dy){if(!c.active()||map[y+dy]?.[x+dx]!=='.')return;x+=dx;y+=dy;moves++;paint();if(x===4&&y===4)c.finish(100000+Math.max(0,30000-Math.round(c.now()-c.s.startAt)));}const dirs=[['↑',0,-1,'ArrowUp'],['←',-1,0,'ArrowLeft'],['↓',0,1,'ArrowDown'],['→',1,0,'ArrowRight']];dirs.forEach(([l,a,b])=>button(c.root,l,()=>move(a,b)));paint();return {key(e){const d=dirs.find(v=>v[3]===e.code);if(d){e.preventDefault();move(d[1],d[2]);}}};}};

VL.labirinto = {default:defaultGame};
})(window.VL);
