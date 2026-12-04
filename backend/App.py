from flask import Flask, request
from flask_cors import CORS
import secrets
import time

app = Flask(__name__)
CORS(app)

app.config["MAX_CONTENT_LENGTH"] = 4096

salas = {}


MAX_JUGADORES = 10
MAX_SALAS = 100
TIEMPO_DESCONEXION = 15

def validar_nombre(nombre):
    if not isinstance(nombre, str):
        return False
    nombre = nombre.strip()
    return 1 <= len(nombre) <= 24

def crear_jugador(nombre):
    return {
        "id": secrets.token_hex(4),
        "token": secrets.token_hex(32),
        "nombre": nombre,
        "puntaje": 0,
        "ultima_conexion": time.monotonic()
    }

def autenticar_jugador(sala):
    autorizacion = request.headers.get("Authorization", "")
    if not autorizacion.startswith("Bearer "):
        return None
    token = autorizacion[7:]
    if len(token) != 64:
        return None
    if not all(c in "0123456789abcdef" for c in token):
        return None
    for jugador in sala["jugadores"]:
        if secrets.compare_digest(jugador["token"],token):
            return jugador
    return None

def sala_publica(sala):
    ahora = time.monotonic()

    return {
        "codigo": sala["codigo"],
        "estado": sala["estado"],
        "anfitrion": sala["anfitrion"],
        "anfitrion_id": sala["anfitrion_id"],
        "jugadores": [
            {
                "id": jugador["id"],
                "nombre": jugador["nombre"],
                "puntaje": jugador["puntaje"],
                "conectado": (
                    ahora - jugador["ultima_conexion"] <= TIEMPO_DESCONEXION
                )
            }
            for jugador in sala["jugadores"]
        ]
    }



@app.errorhandler(413)
def solicitud_demasiado_grande(error):
    return {"error": "La solicitud es demasiado grande."}, 413

@app.post('/api/salas')
def create_sala():
    data = request.get_json(silent=True)

    if not isinstance(data, dict):
        return {"error": "Datos incorrectos."}, 400

    nombre = data.get("nombre","")

    if not validar_nombre(nombre):
        return {"error": "Nombre no valido, debe tener una cantidad de entre 1 a 24 caracteres."}, 400

    nombre = nombre.strip()

    if len(salas) >= MAX_SALAS:
        return {"error": "No hay capacidad para crear más salas, por favor intente después."}, 503

    codigo = secrets.token_hex(2).upper()

    while codigo in salas:
        codigo = secrets.token_hex(2).upper()

    jugador = crear_jugador(nombre)

    sala = {
        "codigo": codigo,
        "estado": "en espera",
        "anfitrion": nombre,
        "anfitrion_id": jugador["id"],
        "jugadores": [jugador]
    }

    salas[codigo] = sala

    return {
        **sala_publica(sala),
        "jugador_id": jugador["id"],
        "token": jugador["token"]
    }, 201

@app.post('/api/salas/<codigo>/jugadores')
def join_sala(codigo):
    codigo = codigo.strip().upper()

    sala = salas.get(codigo)

    if sala is None:
        return {"error": "Sala no encontrada."}, 404

    if sala["estado"] != "en espera":
        return {"error": "La partida ya ha comenzado."}, 409

    data = request.get_json(silent=True)

    if not isinstance(data, dict):
        return {"error": "Datos incorrectos."}, 400

    nombre = data.get("nombre","")

    if not validar_nombre(nombre):
        return {"error": "Nombre no valido, debe tener una cantidad de entre 1 a 24 caracteres."}, 400

    nombre = nombre.strip()

    if len(sala["jugadores"]) >= MAX_JUGADORES:
        return {"error": "La sala está llena."}, 409

    for jugador in sala["jugadores"]:
        if jugador["nombre"].lower() == nombre.lower():
            return {"error": "Este nombre ya esta siendo utilizado."}, 409

    jugador = crear_jugador(nombre)

    sala["jugadores"].append(jugador)

    return {
        **sala_publica(sala),
        "jugador_id": jugador["id"],
        "token": jugador["token"]
    }, 200

@app.get('/api/salas/<codigo>')
def get_sala(codigo):
    codigo = codigo.strip().upper()
    sala = salas.get(codigo)

    if sala is None:
        return {"error": "La sala no existe."}, 404

    jugador = autenticar_jugador(sala)

    if jugador is None:
        return {"error": "No autorizado para consultar esta sala."}, 401

    jugador["ultima_conexion"] = time.monotonic()

    return sala_publica(sala), 200

if __name__ == '__main__':
    app.run(port=5001, debug=True)