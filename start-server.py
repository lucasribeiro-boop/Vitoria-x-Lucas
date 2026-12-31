#!/usr/bin/env python3
"""Servidor estático de teste, sem dependências. Não altera ficheiros nem regras Firebase.

    python start-server.py              # só este computador; abre o navegador
    python start-server.py --lan        # permite aparelhos da mesma rede privada
    python start-server.py --no-browser # apenas inicia o servidor
"""
from __future__ import annotations

import argparse
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
import socket
import sys
import threading
import webbrowser

ROOT = Path(__file__).resolve().parent


class Handler(SimpleHTTPRequestHandler):
    extensions_map = {**SimpleHTTPRequestHandler.extensions_map, '.js': 'text/javascript', '.css': 'text/css'}

    def end_headers(self) -> None:
        # Durante desenvolvimento, evita misturar ficheiros de duas versões em cache.
        self.send_header('Cache-Control', 'no-store')
        super().end_headers()

    def list_directory(self, path):
        self.send_error(403, 'Listagem de pastas desativada.')
        return None

    def do_GET(self) -> None:
        if self.path.split('?', 1)[0] == '/favicon.ico':
            self.send_response(204)
            self.end_headers()
            return
        super().do_GET()


def local_address() -> str:
    try:
        candidates = socket.getaddrinfo(socket.gethostname(), None, socket.AF_INET)
        for candidate in candidates:
            address = candidate[4][0]
            if not address.startswith('127.'):
                return address
    except OSError:
        pass
    return 'IP-DO-COMPUTADOR'


def main() -> int:
    parser = argparse.ArgumentParser(description='Abrir VITÓRIA X LUCAS por HTTP.')
    parser.add_argument('--lan', action='store_true', help='Permite acesso na rede local (Wi-Fi privada).')
    parser.add_argument('--no-browser', action='store_true', help='Não abrir automaticamente o navegador.')
    parser.add_argument('--port', type=int, default=8000, help='Porta inicial (padrão: 8000).')
    args = parser.parse_args()
    if not 1024 <= args.port <= 65515:
        parser.error('Escolha uma porta entre 1024 e 65515.')
    if not (ROOT / 'index.html').is_file():
        print('Não encontrei index.html ao lado deste script. Extraia TODO o ZIP para uma pasta nova.')
        return 1
    host = '0.0.0.0' if args.lan else '127.0.0.1'
    server = None
    for port in range(args.port, args.port + 20):
        try:
            server = ThreadingHTTPServer((host, port), partial(Handler, directory=str(ROOT)))
            break
        except OSError:
            continue
    if server is None:
        print('Não foi possível abrir uma porta. Verifique o firewall ou escolha --port 8100.')
        return 1
    url = f'http://localhost:{server.server_port}/'
    print('\nVITÓRIA X LUCAS — v4.1.1\n', flush=True)
    print('Pasta: ' + str(ROOT), flush=True)
    print('Abra:  ' + url, flush=True)
    if args.lan:
        print(f'Outro aparelho, na mesma rede: http://{local_address()}:{server.server_port}/', flush=True)
        print('Autorize acesso no firewall apenas para a sua rede privada. Não exponha este servidor à Internet.', flush=True)
    else:
        print('Acesso apenas neste computador. Para dois aparelhos use --lan ou publique em HTTPS.', flush=True)
    print('Mantenha esta janela aberta. Ctrl+C encerra o servidor.', flush=True)
    if not args.no_browser:
        opener = threading.Thread(target=lambda: webbrowser.open(url), daemon=True)
        opener.start()
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print('\nServidor encerrado.')
    finally:
        server.server_close()
    return 0


if __name__ == '__main__':
    sys.exit(main())
