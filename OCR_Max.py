import functools
import http.server
import pathlib
import webbrowser

URL = "http://localhost:8000"
dossier = pathlib.Path(__file__).parent
gestionnaire = functools.partial(http.server.SimpleHTTPRequestHandler, directory=str(dossier))

try:
    with http.server.ThreadingHTTPServer(("127.0.0.1", 8000), gestionnaire) as serveur:
        print("OCR_Max sur " + URL + " (Ctrl+C pour quitter)")
        webbrowser.open(URL)
        serveur.serve_forever()
except OSError:
    print("Le port 8000 est déjà utilisé, ouverture de la page.")
    webbrowser.open(URL)