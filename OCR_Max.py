import functools
import http.server
import pathlib
import webbrowser

dossier = pathlib.Path(__file__).parent
gestionnaire = functools.partial(http.server.SimpleHTTPRequestHandler, directory=str(dossier))

with http.server.ThreadingHTTPServer(("127.0.0.1", 8000), gestionnaire) as serveur:
    print("OCR_Max sur http://localhost:8000 (Ctrl+C pour quitter)")
    webbrowser.open("http://localhost:8000")
    serveur.serve_forever()