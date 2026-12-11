from flask import Flask, request, send_from_directory
from flask_cors import CORS
import secrets
import time
from personajes import PERSONAJES
import random
from pathlib import Path

app = Flask(__name__)
CORS(app)

app.config["MAX_CONTENT_LENGTH"] = 4096

salas = {}


MAX_JUGADORES = 10
MAX_SALAS = 100
TIEMPO_DESCONEXION = 15
DIRECTORIO_IMAGENES = Path(__file__).resolve().parent / "imagenes"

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

def sala_publica(sala, jugador_id=None):
    ahora = time.monotonic()
    jugadores_publicos = []

    for jugador in sala["jugadores"]:
        datos = {
            "id": jugador["id"],
            "nombre": jugador["nombre"],
            "puntaje": jugador["puntaje"],
            "conectado": (ahora - jugador["ultima_conexion"] <= TIEMPO_DESCONEXION)
        }

        if (
            sala["estado"] == "en partida"
            and jugador_id is not None
            and jugador["id"] != jugador_id
            and "personaje" in jugador
        ):
            datos["personaje"] = {
                "nombre": jugador["personaje"]["nombre"]
            }
        jugadores_publicos.append(datos)

    return {
        "codigo": sala["codigo"],
        "estado": sala["estado"],
        "ronda": sala["ronda"],
        "anfitrion": sala["anfitrion"],
        "anfitrion_id": sala["anfitrion_id"],
        "jugadores": jugadores_publicos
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
        "ronda": 0,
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

    return sala_publica(sala, jugador["id"]), 200

@app.delete('/api/salas/<codigo>/jugadores')
def leave_sala(codigo):
    codigo = codigo.strip().upper()
    sala = salas.get(codigo)

    if sala is None:
        return {"error": "La sala no existe."}, 404
    jugador = autenticar_jugador(sala)
    if jugador is None:
        return {"error": "Error, no autorizado."}, 401
    sala["jugadores"].remove(jugador)
    if not sala["jugadores"]:
        del salas[codigo]
    elif jugador["id"] == sala["anfitrion_id"]:
        ahora = time.monotonic()
        nuevo_anfitrion = next(
            (j for j in sala["jugadores"] if ahora - j["ultima_conexion"] <= TIEMPO_DESCONEXION),
            sala["jugadores"][0]
        )
        sala["anfitrion_id"] = nuevo_anfitrion["id"]
        sala["anfitrion"] = nuevo_anfitrion["nombre"]
    return {"mensaje": "Has abandonado la sala."}, 200

@app.post('/api/salas/<codigo>/iniciar')
def iniciar_partida(codigo):
    codigo = codigo.strip().upper()
    sala = salas.get(codigo)

    if sala is None:
        return {"error": "La sala no existe."}, 404

    jugador = autenticar_jugador(sala)

    if jugador is None:
        return {"error": "No autorizado."}, 401

    if jugador["id"] != sala["anfitrion_id"]:
        return {"error": "Solo el anfitrion puede iniciar la partida."}, 403

    if sala["estado"] != "en espera":
        return {"error": "La partida ya ha comenzado."}, 409

    if len(sala["jugadores"]) < 2:
        return {"error": "Se necesitan al menos 2 jugadores para iniciar la partida."}, 409

    ahora = time.monotonic()

    if any(ahora - j["ultima_conexion"] > TIEMPO_DESCONEXION for j in sala["jugadores"]):
        return {"error": "Todos los jugadores deben estar conectados para iniciar la partida."}, 409
    
    if len(PERSONAJES) < len(sala["jugadores"]):
        return {"error": "No hay suficientes personajes para todos los jugadores."}, 409
    
    personajes = random.sample(PERSONAJES, len(sala["jugadores"]))

    for j, personaje in zip(sala["jugadores"], personajes):
        j["personaje"] = personaje
    sala["estado"] = "en partida"
    sala["ronda"] = 1
    return {"mensaje": "Partida iniciada correctamente."}, 200

@app.post('/api/salas/<codigo>/rondas')
def nueva_ronda(codigo):
    codigo = codigo.strip().upper()
    sala = salas.get(codigo)

    if sala is None:
            return {"error": "La sala no existe."}, 404
    
    jugador = autenticar_jugador(sala)
    
    if jugador is None:
        return {"error": "No autorizado."}, 401
    
    if jugador["id"] != sala["anfitrion_id"]:
        return {"error": "Solo el anfitrion puede cambiar de ronda."}, 403
    
    if sala["estado"] != "en partida":
        return {"error": "La partida no ha comenzado."}, 409
    
    if len(sala["jugadores"]) < 2:
        return {"error": "Se necesitan al menos 2 jugadores."}, 409
    
    ahora = time.monotonic()

    if any(ahora - j["ultima_conexion"] > TIEMPO_DESCONEXION for j in sala["jugadores"]):
        return {"error": "Todos los jugadores deben estar conectados."}, 409

    anteriores = [j["personaje"] for j in sala["jugadores"]]

    while True:
        personajes = random.sample(PERSONAJES, len(sala["jugadores"]))

        if all(nuevo != anterior for nuevo, anterior in zip(personajes, anteriores)):
            break

    for j, personaje in zip(sala["jugadores"], personajes):
        j["personaje"] = personaje

    sala["ronda"] += 1

    return sala_publica(sala, jugador["id"]), 200

@app.get('/api/salas/<codigo>/jugadores/<jugador_id>/imagen')
def obtener_imagen(codigo, jugador_id):
    codigo = codigo.strip().upper()
    sala = salas.get(codigo)

    if sala is None:
        return {"error": "No autorizado."}, 404
    
    jugador = autenticar_jugador(sala)

    if jugador is None:
        return {"error":"No autorizado."}, 401
    
    if sala["estado"] != "en partida":
        return {"error": "La partida no ha comenzado."}, 409

    if jugador["id"] == jugador_id:
        return {"error": "No puedes ver tu propio personaje."}, 403
    
    objetivo = next(
        (j for j in sala["jugadores"] if j["id"] == jugador_id),
        None
    )

    if objetivo is None or "personaje" not in objetivo:
        return {"error": "Personaje no encontrado."}, 404
    
    respuesta = send_from_directory(
        DIRECTORIO_IMAGENES,
        objetivo["personaje"]["imagen"]
    )

    respuesta.headers["Cache-Control"] = "private, no-store"
    return respuesta

if __name__ == '__main__':
    app.run(port=5001, debug=True)