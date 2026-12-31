/*
 * Firebase real, carregado apenas quando a página é servida por HTTP/HTTPS.
 * Os ficheiros locais continuam a ser scripts clássicos: o menu não depende do CDN.
 * Não existe transporte simulado nem fallback de dados offline.
 */
(function (VL) {
  'use strict';

  const { firebaseConfig } = VL.firebase_config;
  const SDK_VERSION = '10.14.1'; // Mantém a versão do projeto; todos os módulos usam a mesma.
  const TIMEOUT_MS = 20000;
  let context = null;
  let pending = null;
  let appModule = null;
  let authModule = null;
  let databaseModule = null;

  function applicationError(code, message, stage) {
    const error = new Error(message);
    error.code = code;
    error.stage = stage;
    error.source = 'application';
    return error;
  }

  // Timeout de LEITURA/inicialização. Nunca implica que uma escrita foi cancelada.
  function withTimeout(promise, ms, code, message, stage) {
    let timer;
    const timeout = new Promise((_, reject) => {
      timer = setTimeout(() => reject(applicationError(code, message, stage)), ms);
    });
    return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
  }

  function validateConfiguration(protocol = location.protocol) {
    if (protocol !== 'http:' && protocol !== 'https:') {
      throw applicationError('app/http-required',
        'Esta página não está aberta por HTTP/HTTPS. Abrir index.html diretamente não inicia o multiplayer.',
        'environment');
    }
    const missing = ['apiKey', 'authDomain', 'databaseURL', 'projectId', 'appId']
      .filter(key => !firebaseConfig[key] || !firebaseConfig[key].trim());
    if (missing.length) {
      throw applicationError('app/config-missing',
        'Configuração Firebase incompleta: ' + missing.join(', ') + '. Edite js/firebase-config.js.', 'configuration');
    }
    let url;
    try { url = new URL(firebaseConfig.databaseURL); } catch (_) { /* Validado abaixo. */ }
    if (!url || url.protocol !== 'https:' ||
        !/(\.firebaseio\.com|\.firebasedatabase\.app)$/.test(url.hostname) ||
        (url.pathname !== '/' && url.pathname !== '') || url.search || url.hash) {
      throw applicationError('app/database-url-invalid',
        'databaseURL deve ser a URL HTTPS da instância Realtime Database, sem /rooms, .json ou parâmetros.', 'configuration');
    }
  }

  // Preserva error.code e error.message originais. A orientação não substitui o erro.
  function describeError(error, stage = 'database') {
    const code = String(error?.code || error?.name || 'Error');
    const technical = String(error?.message || error || 'Erro sem mensagem.');
    const key = (code + ' ' + technical).toLowerCase();
    let action = 'Verifique os detalhes abaixo e tente novamente. O jogo não confirmou uma ligação utilizável.';
    if (code === 'app/http-required') {
      action = 'Extraia o ZIP e execute INICIAR-JOGO.bat (Windows) ou python start-server.py. Não abra index.html com dois cliques.';
    } else if (code === 'app/config-missing' || code === 'app/database-url-invalid') {
      action = 'Confirme a configuração em js/firebase-config.js e recarregue a página.';
    } else if (/operation-not-allowed|admin-restricted-operation/.test(key)) {
      action = 'No Firebase Console: Authentication → Sign-in method → Anonymous (Anónimo) → Ativar e guardar. Depois use Tentar novamente.';
    } else if (/configuration-not-found/.test(key)) {
      action = 'Inicialize Authentication no projeto vitoria-x-lucas e ative o fornecedor Anonymous (Anónimo).';
    } else if (/invalid-api-key|api_key_invalid|app-not-authorized|api-key/.test(key)) {
      action = 'Confirme a apiKey e eventuais restrições dessa chave no Google Cloud. A chave, o appId e a base de dados devem pertencer ao mesmo projeto.';
    } else if (/unauthorized-domain/.test(key)) {
      action = 'Confirme o domínio mostrado abaixo em Authentication → Settings → Authorized domains e as restrições da chave. Autorize apenas os endereços de teste/publicação necessários.';
    } else if (/permission.?denied/.test(key)) {
      action = 'A base de dados recusou a operação. Publique database.rules.json no Realtime Database do projeto correto. Se App Check estiver imposto, configure-o antes de testar. Não torne a base pública.';
    } else if (/too-many-requests|quota/.test(key)) {
      action = 'O Firebase limitou os pedidos. Evite novas tentativas repetidas e verifique as quotas/limites no Console.';
    } else if (/network-request-failed|failed to fetch|importing a module|module script|sdk-timeout|networkerror/.test(key)) {
      action = 'Verifique Internet, extensões, proxy/firewall e acesso a www.gstatic.com, identitytoolkit.googleapis.com, securetoken.googleapis.com e ao domínio Realtime Database.';
    } else if (/connection-timeout|read-timeout/.test(key)) {
      action = 'Não houve confirmação dentro do prazo; o SDK não forneceu um erro específico do servidor. Confirme databaseURL, rede/firewall e use Tentar novamente. A reconexão automática continua ativa.';
    } else if (/auth-timeout/.test(key)) {
      action = 'A autenticação não respondeu dentro do prazo. Confirme a rede e o fornecedor Anonymous no Firebase; não é possível concluir qual falhou apenas com este timeout.';
    } else if (/app\/browser-offline/.test(key)) {
      action = 'O navegador informou ausência de rede. Restabeleça a Internet; a ligação será novamente verificada. Nenhuma sala fictícia será criada.';
    } else if (/session-ended|user-changed/.test(key)) {
      action = 'A sessão de autenticação mudou. Recarregue a página para entrar novamente com uma sessão válida.';
    }
    return { code, technical, action, stage: error?.stage || stage,
      source: error?.source === 'application' ? 'Aplicação (não é um código devolvido pelo Firebase)' : 'SDK / navegador' };
  }

  function makeRoomCode() {
    const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // 32 símbolos; 6 caracteres.
    return Array.from(crypto.getRandomValues(new Uint8Array(6)), n => alphabet[n % alphabet.length]).join('');
  }

  async function connect(onProgress = () => {}) {
    validateConfiguration();
    if (context && context.auth.currentUser?.uid === context.uid) return context;
    if (pending) return pending;
    pending = (async () => {
      let stage = 'sdk';
      try {
        onProgress(stage);
        if (!appModule) {
          const base = 'https://www.gstatic.com/firebasejs/' + SDK_VERSION + '/';
          [appModule, authModule, databaseModule] = await withTimeout(Promise.all([
            import(base + 'firebase-app.js'),
            import(base + 'firebase-auth.js'),
            import(base + 'firebase-database.js')
          ]), TIMEOUT_MS, 'app/sdk-timeout', 'O carregamento do SDK Firebase não terminou dentro de 20 segundos.', stage);
        }
        // Preserva o nome da aplicação v4.1 para reutilizar a sessão já existente.
        const name = '[DEFAULT]';
        const app = appModule.getApps().find(item => item.name === name) || appModule.initializeApp(firebaseConfig);
        stage = 'auth';
        onProgress(stage);
        let auth;
        try {
          // Sessão por aba. Se o armazenamento estiver bloqueado, a autenticação
          // continua REAL, apenas sem persistência após fechar/recarregar a página.
          auth = authModule.initializeAuth(app, {
            persistence: [authModule.browserSessionPersistence, authModule.inMemoryPersistence]
          });
        } catch (error) {
          if (error.code !== 'auth/already-initialized') throw error;
          auth = authModule.getAuth(app);
        }
        await withTimeout(auth.authStateReady(), TIMEOUT_MS, 'app/auth-timeout',
          'A recuperação da sessão de autenticação não terminou dentro de 20 segundos.', stage);
        const user = auth.currentUser || (await withTimeout(authModule.signInAnonymously(auth), TIMEOUT_MS,
          'app/auth-timeout', 'A autenticação anónima não terminou dentro de 20 segundos.', stage)).user;
        stage = 'database';
        onProgress(stage);
        // URL explícita: nunca selecionar implicitamente outra instância.
        const db = databaseModule.getDatabase(app, firebaseConfig.databaseURL);
        context = { ...databaseModule, app, auth, db, uid: user.uid, onAuthStateChanged: authModule.onAuthStateChanged };
        return context;
      } catch (error) {
        // A anotação não apaga o código/mensagem originais.
        if (!error.stage) error.stage = stage;
        throw error;
      }
    })();
    try { return await pending; } finally { pending = null; }
  }

  VL.firebase = { connect, describeError, applicationError, withTimeout, validateConfiguration, makeRoomCode, SDK_VERSION };
})(window.VL);
