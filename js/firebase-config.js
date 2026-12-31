// Configuração Web pública do projeto vitoria-x-lucas.
// Não colocar chaves privadas, tokens de acesso ou contas de serviço neste ficheiro.
// Authentication Anonymous e database.rules.json são configurados no Firebase Console.
(function(VL){
'use strict';
const firebaseConfig = {
  apiKey: "AIzaSyBgy3Ho7arQ8WMtGgoC7S6JgxrE3eIexvc",
  authDomain: "vitoria-x-lucas.firebaseapp.com",
  databaseURL: "https://vitoria-x-lucas-default-rtdb.firebaseio.com",
  projectId: "vitoria-x-lucas",
  storageBucket: "vitoria-x-lucas.firebasestorage.app",
  messagingSenderId: "109218010925",
  appId: "1:109218010925:web:5af803a41b077f113fa5a4",
  measurementId: "G-81Z5ZMRRJQ"
};
VL.firebase_config = {firebaseConfig};
})(window.VL);
