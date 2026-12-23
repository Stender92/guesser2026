from flask import Flask, request, send_from_directory
from flask_cors import CORS
import secrets
import time
from personajes import PERSONAJES, COLECCIONES
import random
from pathlib import Path
from flask_socketio import SocketIO, join_room
import emoji
from datetime import datetime, timedelta, timezone
from threading import RLock

app = Flask(
    __name__,
    static_folder="dist",
    static_url_path=""
)
CORS(app)

socketio = SocketIO(
    app,
    async_mode="threading",
    ping_interval=3,
    ping_timeout=5
)

conexiones = {}

app.config["MAX_CONTENT_LENGTH"] = 4096

salas = {}

bloqueo_salas = RLock()

MAX_JUGADORES = 10
MAX_SALAS = 100
TIEMPO_DESCONEXION = 15
DIRECTORIO_IMAGENES = Path(__file__).resolve().parent / "imagenes"
INTERVALO_EMOJIS = 1
TOTAL_RONDAS = 3
TIEMPO_PREGUNTAS = 90
TIEMPOS_PERMITIDOS = (30, 60, 90, 120, 180, 300)
TIEMPO_VOTACION = 15
TIEMPO_RESULTADO = 5
MAX_SOLICITUDES = 3

def obtener_personajes_disponibles(colecciones):
    ids = set()

    for clave in colecciones:
        if clave in COLECCIONES:
            ids.update(COLECCIONES[clave]["personajes"])

    return [
        personaje
        for personaje in PERSONAJES
        if personaje["id"] in ids
    ]

def colecciones_publicas():
    return [
        {
            "id": clave,
            "nombre": coleccion["nombre"],
            "icono": coleccion["icono"],
            "cantidad": len(
                obtener_personajes_disponibles([clave])
            )
        }
        for clave, coleccion in COLECCIONES.items()
    ]

def validar_nombre(nombre):
    if not isinstance(nombre, str):
        return False
    nombre = nombre.strip()
    return 1 <= len(nombre) <= 24

def buscar_jugador(sala, jugador_id):
    for jugador in sala["jugadores"]:
        if jugador["id"] == jugador_id:
            return jugador
    return None

def crear_jugador(nombre):
    return {
        "id": secrets.token_hex(4),
        "token": secrets.token_hex(32),
        "nombre": nombre,
        "puntaje": 0,
        "conexiones": set(),
        "ultimo_emoji": None
    }

def sortear_turnos(sala):
    jugadores = [
        jugador["id"]
        for jugador in sala["jugadores"]
    ]

    random.shuffle(jugadores)

    sala["orden_turnos"] = jugadores
    sala["turno"] = 0
    sala["jugador_activo_id"] = None

def iniciar_turno(sala):
    sala["turno"] += 1

    sala["jugador_activo_id"] = sala["orden_turnos"][
        sala["turno"] - 1
    ]

    sala["fase"] = "preguntas"
    sala["solicitudes_usadas"] = 0
    sala["votos"] = {}
    sala["resultado"] = None
    sala["tiempo_restante_preguntas"] = None

    sala["tiempo_limite"] = (
        datetime.now(timezone.utc)
        + timedelta(seconds=sala["tiempo_preguntas"])
    )

def resolver_votacion(sala):
    if sala["fase"] != "votacion":
        return

    presentes = {
        j["id"]
        for j in sala["jugadores"]
        if j["conexiones"]
    }

    if sala["jugador_activo_id"] not in presentes:
        avanzar_turno(sala)
        return

    total_votantes = len(presentes) - 1

    sala["votos"] = {
        jugador_id: voto
        for jugador_id, voto in sala["votos"].items()
        if jugador_id in presentes
    }

    votos_si = sum(
        1 for voto in sala["votos"].values() if voto
    )

    votos_no = len(sala["votos"]) - votos_si

    mayoria = (total_votantes // 2) + 1

    acierto = votos_si >= mayoria

    puntos = 0

    if acierto:
        jugador_activo = buscar_jugador(sala, sala["jugador_activo_id"])

        if jugador_activo is not None:
            jugador_activo["puntaje"] += 1
            puntos = 1

    sala["fase"] = "resultado"

    sala["resultado"] = {
        "tipo": "votacion",
        "jugador_id": sala["jugador_activo_id"],
        "acierto": acierto,
        "votos_si": votos_si,
        "votos_no": votos_no,
        "total_votantes": total_votantes,
        "puntos": puntos
    }

    sala["tiempo_limite"] = (
        datetime.now(timezone.utc)
        + timedelta(seconds=TIEMPO_RESULTADO)
    )

def finalizar_por_tiempo(sala):
    sala["fase"] = "resultado"

    sala["resultado"] = {
        "tipo": "tiempo_agotado",
        "jugador_id": sala["jugador_activo_id"],
        "acierto": False,
        "mensaje": "Se acabó el tiempo."
    }

    sala["votos"] = {}

    sala["tiempo_limite"] = (
        datetime.now(timezone.utc)
        + timedelta(seconds=TIEMPO_RESULTADO)
    )

def generar_ranking(sala):
    jugadores = sorted(
        sala["jugadores"],
        key=lambda jugador : jugador["puntaje"],
        reverse=True
    )

    ranking = []
    puntaje_anterior = None
    posicion = 0

    for indice, jugador in enumerate(jugadores):
        if jugador["puntaje"] != puntaje_anterior:
            posicion = indice + 1

        ranking.append({
            "id": jugador["id"],
            "nombre": jugador["nombre"],
            "puntaje": jugador["puntaje"],
            "posicion": posicion
        })

        puntaje_anterior = jugador["puntaje"]

    return ranking

def finalizar_partida(sala):
    sala["ranking"] = generar_ranking(sala)
    sala["estado"] = "finalizada"
    sala["fase"] = None
    sala["jugador_activo_id"] = None
    sala["tiempo_limite"] = None
    sala["tiempo_restante_preguntas"] = None
    sala["votos"] = {}
    sala["resultado"] = None

def repartir_personajes(sala, disponibles):
    jugadores = sala["jugadores"]
    usos = sala["usos_personajes"]

    opciones = list(disponibles)

    random.shuffle(opciones)

    opciones.sort(
        key=lambda p: usos.get(p["id"], 0)
    )

    elegidos = opciones[:len(jugadores)]

    for i, jugador in enumerate(jugadores):
        anterior = jugador.get("personaje")

        if anterior and anterior["id"] == elegidos[i]["id"]:
            otro = (i + 1) % len(jugadores)

            elegidos[i], elegidos[otro] = (
                elegidos[otro],
                elegidos[i]
            )

    for jugador, personaje in zip(jugadores, elegidos):
        jugador["personaje"] = personaje

        clave = personaje["id"]

        usos[clave] = usos.get(clave, 0) + 1

def preparar_nueva_ronda(sala):
    sala["ronda"] += 1

    disponibles = obtener_personajes_disponibles(
        sala["colecciones"]
    )

    repartir_personajes(sala, disponibles)

    sortear_turnos(sala)
    iniciar_turno(sala)

def avanzar_turno(sala):
    if len(sala["jugadores"]) < 2:
        finalizar_partida(sala)
        return

    ids_presentes = {
        jugador["id"]
        for jugador in sala["jugadores"]
    }

    while sala["turno"] < len(sala["orden_turnos"]):
        siguiente_id = sala["orden_turnos"][sala["turno"]]

        if siguiente_id in ids_presentes:
            iniciar_turno(sala)
            return

        sala["turno"] += 1

    if sala["ronda"] >= sala["total_rondas"]:
        finalizar_partida(sala)
        return

    preparar_nueva_ronda(sala)

def revisar_ausencias(sala):
    ahora = time.monotonic()
    presentes = set()

    for j in sala["jugadores"]:
        if j["conexiones"]:
            presentes.add(j["id"])
        else:
            desde = j.setdefault("desconectado_desde", ahora)

            if ahora - desde < TIEMPO_DESCONEXION:
                presentes.add(j["id"])

    if len(presentes) < 2:
        finalizar_partida(sala)
        return True

    if (
        sala["fase"] in ("preguntas", "votacion")
        and sala["jugador_activo_id"] not in presentes
    ):
        avanzar_turno(sala)
        return True

    if sala["fase"] == "votacion":
        antes = len(sala["votos"])

        for id_voto in list(sala["votos"]):
            if id_voto not in presentes:
                sala["votos"].pop(id_voto)

        if len(sala["votos"]) >= len(presentes) - 1:
            resolver_votacion(sala)
            return True

        return antes != len(sala["votos"])

    return False

def controlar_partida(codigo, sala_original):
    while True:
        socketio.sleep(0.25)

        with bloqueo_salas:
            sala = salas.get(codigo)

            if sala is not sala_original:
                return

            if sala["estado"] != "en partida":
                return

            if revisar_ausencias(sala):
                publicar_sala(codigo)
                continue

            limite = sala["tiempo_limite"]

            if limite is None:
                continue

            if datetime.now(timezone.utc) < limite:
                continue

            if sala["fase"] == "preguntas":
                finalizar_por_tiempo(sala)
                publicar_sala(codigo)

            elif sala["fase"] == "votacion":
                resolver_votacion(sala)
                publicar_sala(codigo)

            elif sala["fase"] == "resultado":
                avanzar_turno(sala)
                publicar_sala(codigo)

def validar_token(sala, token):
    if not isinstance(token, str):
        return None
    if len(token) != 64:
        return None
    if not all(c in "0123456789abcdef" for c in token):
        return None
    for jugador in sala["jugadores"]:
        if secrets.compare_digest(jugador["token"], token):
            return jugador
    return None

def autenticar_jugador(sala):
    autorizacion = request.headers.get("Authorization", "")
    if not autorizacion.startswith("Bearer "):
        return None
    token = autorizacion[7:]

    return validar_token(sala,token)

def sala_publica(sala, jugador_id=None):
    jugadores_publicos = []

    for jugador in sala["jugadores"]:
        datos = {
            "id": jugador["id"],
            "nombre": jugador["nombre"],
            "puntaje": jugador["puntaje"],
            "conectado": bool(jugador["conexiones"])
        }

        if (
            sala["estado"] == "en partida"
            and jugador_id is not None
            and jugador["id"] == sala["jugador_activo_id"]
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
        "fase": sala["fase"],

        "ronda": sala["ronda"],
        "total_rondas": sala["total_rondas"],

        "turno": sala["turno"],
        "total_turnos": len(sala["orden_turnos"]),
        "jugador_activo_id": sala["jugador_activo_id"],

        "tiempo_limite": (
            sala["tiempo_limite"].isoformat()
            if sala["tiempo_limite"] is not None
            else None
        ),

        "hora_servidor": datetime.now(timezone.utc).isoformat(),
        "tiempo_preguntas": sala["tiempo_preguntas"],
        "tiempos_permitidos": TIEMPOS_PERMITIDOS,

        "duracion_fase": {
            "preguntas": sala["tiempo_preguntas"],
            "votacion": TIEMPO_VOTACION,
            "resultado": TIEMPO_RESULTADO
        }.get(sala["fase"], 0),

        "cantidad_votos": len(sala["votos"]),
        "ya_voto": jugador_id in sala["votos"],
        "resultado": sala["resultado"],
        "ranking": sala["ranking"],
        "colecciones": sala["colecciones"],
        "colecciones_disponibles": colecciones_publicas(),
        "cantidad_personajes": len(
            obtener_personajes_disponibles(sala["colecciones"])
        ),
        "anfitrion": sala["anfitrion"],
        "anfitrion_id": sala["anfitrion_id"],
        "jugadores": jugadores_publicos,
        "solicitudes_restantes": MAX_SOLICITUDES - sala["solicitudes_usadas"],
        "max_solicitudes": MAX_SOLICITUDES,
    }

def publicar_sala(codigo):
    sala = salas.get(codigo)

    if sala is None:
        return
    for sid, conexion in list(conexiones.items()):
        if conexion["codigo"] != codigo:
            continue
        jugador = buscar_jugador(sala, conexion["jugador_id"])

        if jugador is None:
            continue
        socketio.emit(
            "sala:estado",
            sala_publica(sala, jugador["id"]),
            to=sid
        )
    
@socketio.on("sala:entrar")
def conectar_sala(data):
    if not isinstance(data, dict):
        return {"ok": False, "error": "Datos incorrectos"}

    codigo = data.get("codigo", "")
    token = data.get("token", "")

    if not isinstance(codigo, str):
        return {"ok": False, "error": "Codigo incorrecto"}

    codigo = codigo.strip().upper()
    sala = salas.get(codigo)

    if sala is None:
        return {"ok": False, "error": "La sala no existe."}

    jugador = validar_token(sala,token)

    if jugador is None:
        return {"ok": False, "error": "No autorizado."}

    if request.sid in conexiones:
        return {"ok": False, "error": "Conexion ya registrada."}

    conexiones[request.sid] = {
        "codigo": codigo,
        "jugador_id": jugador["id"]
    }

    jugador["conexiones"].add(request.sid)
    jugador.pop("desconectado_desde", None)

    if jugador["id"] == sala["jugador_activo_id"]:
        print(
            f"[RECONEXION] {jugador['nombre']} "
            f"en sala {codigo}."
        )

    join_room(codigo)

    publicar_sala(codigo)
    
    return {"ok": True}

@socketio.on("disconnect")
def desconectar_socket(reason=None):
    conexion = conexiones.pop(request.sid, None)

    if conexion is None:
        return

    codigo = conexion["codigo"]
    sala = salas.get(codigo)

    if sala is None:
        return

    jugador = buscar_jugador(sala, conexion["jugador_id"])

    if jugador is None:
        return

    jugador["conexiones"].discard(request.sid)

    if not jugador["conexiones"]:
        jugador["desconectado_desde"] = time.monotonic()

    publicar_sala(codigo)

@socketio.on("acierto:pedir")
def pedir_acierto():
    with bloqueo_salas:
        conexion = conexiones.get(request.sid)

        if conexion is None:
            return {"ok": False, "error": "No autorizado."}
        codigo = conexion["codigo"]
        sala = salas.get(codigo)

        if sala is None:
            return {"ok": False, "error": "La sala no existe."}
        if sala["estado"] != "en partida":
            return {"ok": False, "error": "La partida no esta activa."}
        if sala["fase"] != "preguntas":
            return {"ok": False, "error": "No puedes solicitar votacion ahora."}
        if conexion["jugador_id"] != sala["jugador_activo_id"]:
            return {"ok": False, "error": "No es tu turno."}
        if sala ["solicitudes_usadas"] >= MAX_SOLICITUDES:
            return {
                "ok": False,
                "error": "Has agotado tus solicitudes de acierto."
            }
        ahora = datetime.now(timezone.utc)

        if ahora >= sala["tiempo_limite"]:
            return {"ok": False, "error": "Se acabo el tiempo."}

        sala["tiempo_restante_preguntas"] = (
            sala["tiempo_limite"] - ahora
        ).total_seconds()

        sala["solicitudes_usadas"] += 1
        sala["fase"] = "votacion"
        sala["votos"] = {}

        sala["tiempo_limite"] = (
            ahora + timedelta(seconds=TIEMPO_VOTACION)
        )

        publicar_sala(codigo)
        return {"ok": True}

@socketio.on("acierto:votar")
def votar_acierto(data):
    with bloqueo_salas:
        conexion = conexiones.get(request.sid)
        if conexion is None:
            return {"ok": False, "error": "No autorizado."}
        if not isinstance(data, dict):
            return {"ok": False, "error": "Datos incorrectos."}

        voto = data.get("voto")

        if not isinstance(voto, bool):
            return {"ok": False, "error": "Voto incorrecto."}

        codigo = conexion["codigo"]
        jugador_id = conexion["jugador_id"]

        sala= salas.get(codigo)

        if sala is None:
            return {"ok": False, "error": "La sala no existe."}
        if sala["estado"] != "en partida":
            return {"ok": False, "error": "La partida no está activa."}

        if sala["fase"] != "votacion":
            return {"ok": False, "error": "No hay una votación activa."}

        if jugador_id == sala["jugador_activo_id"]:
            return {"ok": False, "error": "No puedes votar por ti mismo."}

        if jugador_id in sala["votos"]:
            return {"ok": False, "error": "Ya has votado."}

        if datetime.now(timezone.utc) >= sala["tiempo_limite"]:
            return {"ok": False, "error": "La votacion a terminado."}

        sala["votos"][jugador_id] = voto

        total_votantes = len(sala["jugadores"]) - 1

        if len(sala["votos"]) >= total_votantes:
            resolver_votacion(sala)

        publicar_sala(codigo)

        return {"ok": True}

@socketio.on("acierto:cancelar")
def cancelar_acierto():
    with bloqueo_salas:
        conexion = conexiones.get(request.sid)

        if conexion is None:
            return {"ok": False, "error": "No autorizado."}

        codigo = conexion["codigo"]
        sala = salas.get(codigo)

        if sala is None:
            return {"ok": False, "error": "La sala no existe."}

        if sala["estado"] != "en partida":
            return {"ok": False, "error": "La partida no está activa."}

        if sala["fase"] != "votacion":
            return {"ok": False, "error": "No hay una votación activa."}

        if conexion["jugador_id"] != sala["jugador_activo_id"]:
            return {"ok": False, "error": "Solo el jugador activo puede cancelar."}

        ahora = datetime.now(timezone.utc)

        if ahora >= sala["tiempo_limite"]:
            return {"ok": False, "error": "La votación ha terminado."}

        restante = sala["tiempo_restante_preguntas"]

        if restante is None or restante <= 0:
            return {"ok": False, "error": "No queda tiempo disponible."}

        sala["fase"] = "preguntas"
        sala["votos"] = {}
        sala["resultado"] = None

        if sala["solicitudes_usadas"] >= MAX_SOLICITUDES:
            return {
                "ok": False,
                "error": "No puedes cancelar tu ultima solicitud."
            }

        sala["tiempo_limite"] = (
            ahora + timedelta(seconds=restante)
        )

        sala["tiempo_restante_preguntas"] = None

        publicar_sala(codigo)

        return {"ok": True}

@socketio.on("partida:finalizar")
def cerrar_partida():
     with bloqueo_salas:
        conexion = conexiones.get(request.sid)

        if conexion is None:
            return {"ok": False, "error": "No autorizado."}

        codigo = conexion["codigo"]
        sala = salas.get(codigo)

        if sala is None:
            return {"ok": False, "error": "La sala no existe."}

        if conexion["jugador_id"] != sala["anfitrion_id"]:
            return {
                "ok": False,
                "error": "Solo el anfitrión puede finalizar la partida."
            }

        if sala["estado"] != "en partida":
            return {
                "ok": False,
                "error": "No hay una partida activa."
            }

        finalizar_partida(sala)

        publicar_sala(codigo)

        return {"ok": True}

@socketio.on("sala:ceder")
def ceder_anfitrion(data=None):
    with bloqueo_salas:
        conexion = conexiones.get(request.sid)

        if not conexion:
            return {"ok": False, "error":"No autorizado."}

        codigo = conexion["codigo"]
        sala = salas.get(codigo)

        if not sala or sala["estado"] not in ("en espera", "en partida"):
            return {"ok": False, "error": "Sala no disponible."}

        if conexion["jugador_id"] != sala["anfitrion_id"]:
            return {
                "ok": False,
                "error": "Solo el anfitrión puede ceder el rol."
            }

        destino = data.get("jugador_id") if isinstance(data, dict) else None

        nuevo = buscar_jugador(sala, destino)

        if (
            not nuevo
            or destino == sala["anfitrion_id"]
            or not nuevo["conexiones"]
        ):
            return {
                "ok": False,
                "error": "Elige a otro jugador conectado."
            }

        sala["anfitrion_id"] = nuevo["id"]
        sala["anfitrion"] = nuevo["nombre"]

        publicar_sala(codigo)

        return {"ok": True}

@socketio.on("tiempo:cambiar")
def cambiar_tiempo(segundos=None):
    with bloqueo_salas:
        conexion = conexiones.get(request.sid)

        if not conexion:
            return {"ok": False, "error": "No autorizado."}

        sala = salas.get(conexion["codigo"])

        if not sala or sala["estado"] != "en espera":
            return {
                "ok": False,
                "error": "La sala no está en espera."
            }

        if conexion["jugador_id"] != sala["anfitrion_id"]:
            return {
                "ok": False,
                "error": "Solo el anfitrión puede cambiar el tiempo."
            }

        if type(segundos) is not int or segundos not in TIEMPOS_PERMITIDOS:
            return {
                "ok": False,
                "error": "Duración no válida."
            }

        sala["tiempo_preguntas"] = segundos

        publicar_sala(sala["codigo"])

        return {"ok": True}

@socketio.on("colecciones:cambiar")
def cambiar_colecciones(data):
    with bloqueo_salas:
        conexion = conexiones.get(request.sid)

        if conexion is None:
            return {"ok": False, "error": "No autorizado."}

        codigo = conexion["codigo"]
        sala = salas.get(codigo)

        if sala is None:
            return {"ok": False, "error": "La sala no existe."}

        if conexion["jugador_id"] != sala["anfitrion_id"]:
            return {
                "ok": False,
                "error": "Solo el anfitrión puede cambiar las colecciones."
            }

        if sala["estado"] != "en espera":
            return {
                "ok": False,
                "error": "No puedes modificar las colecciones durante la partida."
            }

        if not isinstance(data, dict):
            return {"ok": False, "error": "Datos incorrectos."}

        seleccion = data.get("colecciones")

        if not isinstance(seleccion, list) or not seleccion:
            return {
                "ok": False,
                "error": "Selecciona al menos una colección."
            }

        if any(
            not isinstance(clave, str) or clave not in COLECCIONES
            for clave in seleccion
        ):
            return {
                "ok": False,
                "error": "Colección no válida."
            }

        sala["colecciones"] = list(dict.fromkeys(seleccion))

        publicar_sala(codigo)

        return {"ok": True}

@socketio.on("emoji:enviar")
def enviar_emoji(data):
    conexion = conexiones.get(request.sid)
    if conexion is None:
        return {"ok":False, "error": "No autorizado."}
    if not isinstance(data, dict):
        return {"ok":False, "error": "Datos incorrectos."}
    simbolo = data.get("emoji")
    if not isinstance(simbolo, str) or len(simbolo) > 32:
        return {"ok":False, "error": "Emoji incorrecto."}
    if not emoji.is_emoji(simbolo):
        return {"ok":False, "error": "Emoji no valido."}
    sala = salas.get(conexion["codigo"])

    if sala is None:
        return {"ok":False, "error": "La sala no existe."}

    jugador = buscar_jugador(sala, conexion["jugador_id"])

    if jugador is None:
        return {"ok": False, "error": "Jugador no encontrado."}

    ahora = time.monotonic()

    if (
        jugador["ultimo_emoji"] is not None and ahora - jugador["ultimo_emoji"] < INTERVALO_EMOJIS
    ):
        return {
            "ok": False,
            "error": "Espera un momento antes de enviar otro emoji."
        }

    jugador["ultimo_emoji"] = ahora
    evento = {
        "id": secrets.token_hex(8),
        "nombre": jugador["nombre"],
        "emoji": simbolo
    }
    socketio.emit(
        "emoji:recibir",
        evento,
        to=conexion["codigo"]
    )

    return {"ok": True}

@app.get("/")
def inicio():
    return app.send_static_file("index.html")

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
        "fase": None,

        "tiempo_preguntas": TIEMPO_PREGUNTAS,
        "ronda": 0,
        "total_rondas": TOTAL_RONDAS,

        "turno": 0,
        "orden_turnos": [],
        "jugador_activo_id": None,

        "tiempo_limite": None,
        "tiempo_restante_preguntas": None,

        "votos": {},
        "resultado": None,
        "ranking": [],
        "colecciones": list(COLECCIONES.keys()),
        "usos_personajes": {},
        "anfitrion": nombre,
        "anfitrion_id": jugador["id"],
        "jugadores": [jugador],

        "solicitudes_usadas": 0,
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

    publicar_sala(codigo)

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

    return sala_publica(sala, jugador["id"]), 200

@app.post("/api/salas/<codigo>/reconectar")
def reconectar(codigo):
    with bloqueo_salas:
        codigo = codigo.strip().upper()
        sala = salas.get(codigo)

        if sala is None:
            return {"error": "La sala no existe."}, 404

        jugador = autenticar_jugador(sala)

        if jugador is None and sala["estado"] == "en partida":
            reservas = sala.get("reservas", [])

            jugador = autenticar_jugador({
                "jugadores": reservas
            })

            if jugador is not None:
                reservas.remove(jugador)

                jugador["desconectado_desde"] = time.monotonic()

                sala["jugadores"].append(jugador)

                publicar_sala(codigo)

        if jugador is None:
            return {"error": "Sesión no válida."}, 401

        return sala_publica(sala, jugador["id"]), 200

@app.delete('/api/salas/<codigo>/jugadores')
def leave_sala(codigo):
    with bloqueo_salas:
        codigo = codigo.strip().upper()
        sala = salas.get(codigo)

        if sala is None:
            return {"error": "La sala no existe."}, 404

        jugador = autenticar_jugador(sala)

        if jugador is None:
            return {"error": "No autorizado."}, 401

        sala["jugadores"].remove(jugador)

        if sala["estado"] == "en partida":
            if len(sala["jugadores"]) < 2:
                finalizar_partida(sala)
            else:
                sala.setdefault("reservas", []).append(jugador)

        if sala["estado"] == "en partida":
            sala["votos"].pop(jugador["id"], None)

            if jugador["id"] == sala["jugador_activo_id"]:
                avanzar_turno(sala)

            elif (
                sala["fase"] == "votacion"
                and len(sala["votos"]) == len(sala["jugadores"]) - 1
            ):
                resolver_votacion(sala)

        for sid in list(jugador["conexiones"]):
            conexiones.pop(sid, None)
            socketio.server.disconnect(sid, namespace="/")

        jugador["conexiones"].clear()

        if not sala["jugadores"]:
            del salas[codigo]

        else:
            if jugador["id"] == sala["anfitrion_id"]:
                nuevo = next(
                    (j for j in sala["jugadores"] if j["conexiones"]),
                    sala["jugadores"][0]
                )

                sala["anfitrion_id"] = nuevo["id"]
                sala["anfitrion"] = nuevo["nombre"]

            publicar_sala(codigo)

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

    if any(not j["conexiones"] for j in sala["jugadores"]):
        return {"error": "Todos los jugadores deben estar conectados para iniciar la partida."}, 409
    
    disponibles = obtener_personajes_disponibles(
        sala["colecciones"]
    )

    if len(disponibles) < len(sala["jugadores"]):
        return {
            "error": (
                "No hay suficientes personajes en las colecciones "
                "seleccionadas. Selecciona más colecciones."
            )
        }, 409

    sala["usos_personajes"] = {}

    repartir_personajes(sala, disponibles)

    sala["estado"] = "en partida"
    sala["ronda"] = 1

    sortear_turnos(sala)
    iniciar_turno(sala)
    publicar_sala(codigo)
    socketio.start_background_task(
        controlar_partida,
        codigo,
        sala
    )
    return {"mensaje": "Partida iniciada correctamente."}, 200

@app.post('/api/salas/<codigo>/rondas')
def nueva_ronda(codigo):
    return {
        "error": "Las rondas se gestionan automaticamente."
    }, 409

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

    if jugador_id != sala["jugador_activo_id"]:
        return {"error": "El jugador no tiene el turno activo."}, 403    
    
    objetivo = buscar_jugador(sala, jugador_id)

    if objetivo is None or "personaje" not in objetivo:
        return {"error": "Personaje no encontrado."}, 404
    
    imagen = objetivo["personaje"]["imagen"]

    respuesta = send_from_directory(
        DIRECTORIO_IMAGENES,
        imagen
    )

    respuesta.headers["Cache-Control"] = "private, no-store"
    respuesta.headers["X-Content-Type-Options"] = "nosniff"

    return respuesta

if __name__ == '__main__':
    socketio.run(app, port=5001, debug=True)