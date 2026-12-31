// Namespace único e armazenamento tolerante a bloqueios do navegador.
window.VL = {
  storage: {
    getItem(key) { try { return localStorage.getItem(key); } catch (_) { return null; } },
    setItem(key, value) { try { localStorage.setItem(key, value); } catch (_) {} },
    removeItem(key) { try { localStorage.removeItem(key); } catch (_) {} }
  }
};
function showStartupError(message) {
  const node = document.getElementById('startup-error');
  if (node) {
    node.hidden = false;
    node.textContent = 'Erro inesperado ao executar o jogo: ' + message + '. Extraia todos os ficheiros para uma pasta nova e consulte o Console do navegador.';
  }
}
window.addEventListener('error', event => showStartupError(event.message || 'Um ficheiro não pôde ser carregado'));
window.addEventListener('unhandledrejection', event => showStartupError(event.reason?.message || String(event.reason)));
