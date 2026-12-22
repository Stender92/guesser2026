import { useState, useEffect } from 'react';
import './App.css';
import SelectorEmoji from './SelectorEmoji';
import ImagenPersonaje from './ImagenPersonaje';
import Temporizador from './Temporizador';
import { io } from 'socket.io-client';


const socket = io ({
  autoConnect: false,
  transports: ['websocket']
});

function App() {
  const [nombre, setNombre] = useState('');
  const [codigo, setCodigo] = useState(() => {
    const parametros = new URLSearchParams(window.location.search);
    const codigoURL = parametros.get("sala")?.trim().toUpperCase();

    return /^[A-Z0-9]{4}$/.test(codigoURL ?? "")
    ? codigoURL
    : "";
  });
  const [sala, setSala] = useState(null);
  const [token, setToken] = useState("");
  const [jugadorId, setJugadorId] = useState("");
  const [error, setError] = useState("");
  const [mensajeCopia, setMensajeCopia] = useState("");
  const [cambiandoColecciones, setCambiandoColecciones] = useState(false);
  const [emojis, setEmojis] = useState([]);

  function claveSesion(codigoSala, nombreJugador) {
  return `guesser_${codigoSala.toUpperCase()}_${nombreJugador.trim().toLowerCase()}`;
}

  function guardarSala(datos) {
  const { token, jugador_id, ...datosSala } = datos;

  const jugador = datosSala.jugadores.find(
    j => j.id === jugador_id
  );

  const sesion = {
    codigo: datosSala.codigo,
    token,
    jugador_id,
    nombre: jugador.nombre
  };

  sessionStorage.setItem(
    "guesser_sesion",
    JSON.stringify(sesion)
  );

  localStorage.setItem(
    claveSesion(datosSala.codigo, jugador.nombre),
    JSON.stringify(sesion)
  );

  setSala(datosSala);
  setToken(token);
  setJugadorId(jugador_id);
}

  async function crearSala() {
    setError("");
    
    try {
    const respuesta = await fetch('/api/salas', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({nombre})
    });
    const datos = await respuesta.json();

    if (respuesta.ok) {
      guardarSala(datos);
    } else {
      setError(datos.error);
    }
    } catch (error) {
      console.error(error);
      setError("No se pudo conectar con el servidor.");
    }
  }

  async function intentarReconexion(codigoSala) {
  const clave = claveSesion(codigoSala, nombre);

  const guardado = localStorage.getItem(clave);

  if (!guardado) {
    return false;
  }

  const sesion = JSON.parse(guardado);

  const respuesta = await fetch(
    `/api/salas/${codigoSala}`,
    {
      headers: {
        Authorization: `Bearer ${sesion.token}`
      }
    }
  );

  if (respuesta.status === 401 || respuesta.status === 404) {
    localStorage.removeItem(clave);
    return false;
  }

  if (!respuesta.ok) {
    throw new Error("No se pudo recuperar la partida.");
  }

  const datos = await respuesta.json();

  const jugador = datos.jugadores.find(
    j => j.id === sesion.jugador_id
  );

  if (!jugador) {
    localStorage.removeItem(clave);
    return false;
  }

  guardarSala({
    ...datos,
    token: sesion.token,
    jugador_id: sesion.jugador_id
  });

  return true;
}

async function intentarReconexion(codigoSala) {
  const clave = claveSesion(codigoSala, nombre);

  const guardado = localStorage.getItem(clave);

  if (!guardado) {
    return false;
  }

  const sesion = JSON.parse(guardado);

  const respuesta = await fetch(
    `/api/salas/${codigoSala}`,
    {
      headers: {
        Authorization: `Bearer ${sesion.token}`
      }
    }
  );

  if (respuesta.status === 401 || respuesta.status === 404) {
    localStorage.removeItem(clave);
    return false;
  }

  if (!respuesta.ok) {
    throw new Error("No se pudo recuperar la partida.");
  }

  const datos = await respuesta.json();

  const jugador = datos.jugadores.find(
    j => j.id === sesion.jugador_id
  );

  if (!jugador) {
    localStorage.removeItem(clave);
    return false;
  }

  guardarSala({
    ...datos,
    token: sesion.token,
    jugador_id: sesion.jugador_id
  });

  return true;
}

async function unirseSala() {
  setError("");

  try {
    const codigoSala = codigo.trim().toUpperCase();

    if (await intentarReconexion(codigoSala)) {
      return;
    }

    const respuesta = await fetch(
      `/api/salas/${codigoSala}/jugadores`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json"
        },
        body: JSON.stringify({ nombre })
      }
    );

    const datos = await respuesta.json();

    if (respuesta.ok) {
      guardarSala(datos);
    } else {
      setError(datos.error);
    }

  } catch (error) {
    console.error(error);
    setError("No se pudo conectar con el servidor.");
  }
}

    async function actualizarSala() {
      try {
        const respuesta = await fetch(`/api/salas/${sala.codigo}`, {
          headers: {
            'Authorization': `Bearer ${token}`
          }
        });
        const datos = await respuesta.json();

        if (respuesta.ok) {
          setSala(datos);
          setError("");
        } else {
          setError(datos.error);
        } 
      } catch {
        setError("No se pudo conectar con el servidor.");
      }
    }

    async function salirSala() {
      try {
        const respuesta = await fetch(`/api/salas/${sala.codigo}/jugadores`, {
          method: 'DELETE',
          headers: {
            'Authorization': `Bearer ${token}`
          }
        });

        if (respuesta.ok || respuesta.status === 404 || respuesta.status === 401) {
          const jugadorActual = sala.jugadores.find(
            jugador => jugador.id === jugadorId
          );

          if (jugadorActual) {
            localStorage.removeItem(
              claveSesion(sala.codigo, jugadorActual.nombre)
            );
          }
          sessionStorage.removeItem("guesser_sesion");
          window.history.replaceState(
            null,
            "",
            window.location.pathname
          );
          setMensajeCopia("");
          setSala(null);
          setToken("");
          setJugadorId("");
          setCodigo("");
          setError("");
          setEmojis([]);
        } else {
          const datos = await respuesta.json();
          setError(datos.error);
        }
      } catch(error) {
        setError("No se pudo abandonar la sala.");
      }
    }

    async function iniciarPartida(){
      setError("");

      try{
        const respuesta = await fetch(
          `/api/salas/${sala.codigo}/iniciar`, {
            method: 'POST',
            headers: {
              'Authorization': `Bearer ${token}`
            }
          }
        );

        const datos = await respuesta.json();
        if (respuesta.ok) {
          await actualizarSala();
        } else {
          setError(datos.error);
        }

      } catch(error) {
        console.error(error);
        setError("No se pudo iniciar la partida.")
      }
    }

    async function nuevaRonda(){
      setError("");

      try{
        const respuesta = await fetch(
          `/api/salas/${sala.codigo}/rondas`, {
            method: 'POST',
            headers: {
              'Authorization': `Bearer ${token}`
            }
          }
        );

        const datos = await respuesta.json();
        if (respuesta.ok) {
          setSala(datos);
        } else {
          setError(datos.error);
        }

      } catch(error) {
        console.error(error);
        setError("No se pudo iniciar una nueva ronda.")
      }
    }

    function solicitarAcierto() {
      if (!socket.connected) {
        setError("No hay conexion con el servidor.")
        return;
      }

      setError("");
      socket.timeout(5000).emit(
        "acierto:pedir",
        (error, respuesta) => {
          if (error) {
            setError("No se pudo solicitar la votacion.");
            return;
          }
          if (!respuesta?.ok) {
            setError(respuesta?.error || "Error al solicitar la votacion.")
          }
        }
      )
    }

    function votarAcierto(voto) {
      if (!socket.connected) {
        setError("No hay conexion con el servidor.");
        return;
      }
      setError("");

      socket.timeout(5000).emit(
        "acierto:votar",
        { voto },
        (error, respuesta) => {
          if (error) {
            setError("No se pudo enviar el voto.");
            return;
          }
          if (!respuesta?.ok) {
            setError(respuesta?.error || "Error al votar.");
          }
        }
      )
    }

    function cancelarAcierto() {
      if (!socket.connected) {
        setError("No hay conexion con el servidor.");
        return;
      }
      setError("");

      socket.timeout(5000).emit(
        "acierto:cancelar",
        (error, respuesta) => {
          if (error) {
            setError("No se pudo cancelar la votacion.");
            return;
          }
          if (!respuesta?.ok) {
            setError(respuesta?.error || "Error al cancelar.");
          }
        }
      )
    }

function finalizarPartida() {
  if (!socket.connected) {
    setError("No hay conexión con el servidor.");
    return;
  }

  const confirmado = window.confirm(
    "¿Estás seguro de que deseas finalizar la partida?\n\n" +
    "Se conservarán los puntos obtenidos y se mostrará " +
    "la clasificación final."
  );

  if (!confirmado) {
    return;
  }

  setError("");

  socket.timeout(5000).emit(
    "partida:finalizar",
    (error, respuesta) => {
      if (error) {
        setError("No se pudo finalizar la partida.");
        return;
      }

      if (!respuesta?.ok) {
        setError(respuesta?.error || "Error al finalizar la partida.");
      }
    }
  );
}

function cederAnfitrion(jugador) {
  if (!socket.connected) {
    setError("No hay conexión con el servidor.");
    return;
  }

  const confirmado = window.confirm(
    `¿Deseas ceder el rol de anfitrión a ${jugador.nombre}?\n\n` +
    "Perderás los permisos de administración de la sala."
  );

  if (!confirmado) {
    return;
  }

  setError("");

  socket.timeout(5000).emit(
    "sala:ceder",
    { jugador_id: jugador.id },
    (error, respuesta) => {
      if (error) {
        setError("No se pudo transferir el rol de anfitrión.");
        return;
      }

      if (!respuesta?.ok) {
        setError(
          respuesta?.error || "Error al transferir el rol."
        );
      }
    }
  );
}

async function copiarTexto(texto, mensaje) {
  try {
    await navigator.clipboard.writeText(texto);

    setError("");
    setMensajeCopia(mensaje);

  } catch {
    setError("No se pudo copiar al portapapeles.");
  }
}

function copiarCodigo() {
  copiarTexto(sala.codigo, "Código copiado");
}

function copiarEnlace() {
  const enlace = new URL(
    window.location.pathname,
    window.location.origin
  );

  enlace.searchParams.set("sala", sala.codigo);

  copiarTexto(enlace.toString(), "Enlace copiado");
}

function cambiarColeccion(id) {
  if (!socket.connected) {
    setError("No hay conexión con el servidor.");
    return;
  }

  if (sala.anfitrion_id !== jugadorId || cambiandoColecciones) {
    return;
  }

  const actuales = sala.colecciones;

  const nuevas = actuales.includes(id)
    ? actuales.filter(clave => clave !== id)
    : [...actuales, id];

  if (nuevas.length === 0) {
    setError("Debes seleccionar al menos una colección.");
    return;
  }

  setError("");
  setCambiandoColecciones(true);

  socket.timeout(5000).emit(
    "colecciones:cambiar",
    { colecciones: nuevas },
    (error, respuesta) => {
      setCambiandoColecciones(false);

      if (error) {
        setError("No se pudieron actualizar las colecciones.");
        return;
      }

      if (!respuesta?.ok) {
        setError(
          respuesta?.error || "Error al cambiar las colecciones."
        );
      }
    }
  );
}

function enviarEmoji(emoji) {
  if(!socket.connected) {
    setError("No hay conexión con el servidor.");
    return;
  }

  setError("");

  socket.timeout(5000).emit(
    "emoji:enviar",
    { emoji },
    (error, respuesta) => {
      if (error) {
        setError("No se pudo enviar el emoji.");
        return;
      }

      if(!respuesta?.ok) {
        setError(respuesta?.error || "Error al enviar el emoji.");
      }
    }
  );
}

useEffect(() => {
  if (!mensajeCopia) {
    return;
  }

  const temporizador = setTimeout(() => {
    setMensajeCopia("");
  }, 2500);

  return () => clearTimeout(temporizador);
}, [mensajeCopia]);

useEffect(() => {
  async function recuperarSesion() {
    try {
      const guardado = sessionStorage.getItem("guesser_sesion");

      if (!guardado) {
        return;
      }

      const sesion = JSON.parse(guardado);

      const respuesta = await fetch(`/api/salas/${sesion.codigo}`, {
        headers: {
          'Authorization': `Bearer ${sesion.token}`
        }
      });

      if (respuesta.status === 401 || respuesta.status === 404) {
        sessionStorage.removeItem("guesser_sesion");
        return;
      }

      const datos = await respuesta.json();

      if(respuesta.ok) {
        setSala(datos);
        setToken(sesion.token);
        setJugadorId(sesion.jugador_id);
        setError("");
      } else {
        setError(datos.error);
      }
    } catch(error) {
      console.error(error);
      setError("No se pudo recuperar la sesion.");
    }
  } recuperarSesion();
}, []);

useEffect(() => {
  if(!sala?.codigo || !token) {
    return;
  }

  function conectarSala(){
    socket.emit("sala:entrar", {
      codigo: sala.codigo,
      token: token
    },(respuesta) => {
      if (respuesta.ok) {
        console.log("Conectado a la sala mediante Socket.IO.")
      } else {
        setError(respuesta.error);
      }
    });
  }
  function recibirEstado(datos){
    setSala(datos);
  }
  function recibirEmoji(datos){
    const nuevo = {
      ...datos,
      x: 15 + Math.random() * 70
    };
    setEmojis(prev => [...prev.slice(-19), nuevo]);
  }
  function errorConexion(error){
    console.log("Error de Socket.IO:", error.message);
  }

  socket.on("connect", conectarSala);
  socket.on("sala:estado", recibirEstado);
  socket.on("emoji:recibir", recibirEmoji);
  socket.on("connect_error", errorConexion);

  if(socket.connected) {
    conectarSala();
  } else {
    socket.connect();
  }

  return () => {
    socket.off("connect", conectarSala);
    socket.off("sala:estado", recibirEstado);
    socket.off("emoji:recibir", recibirEmoji);
    socket.off("connect_error", errorConexion);
    socket.disconnect();
  };

}, [sala?.codigo, token]);

    if (sala) {
      const jugadorActivo = sala.jugadores.find(
        jugador => jugador.id === sala.jugador_activo_id
      );

      const esMiTurno = sala.jugador_activo_id === jugadorId;

      const ranking = sala.ranking ?? [];

      const ganadores = ranking.filter(
        jugador => jugador.posicion === 1
      );

      const medallas = {
        1: "🥇",
        2: "🥈",
        3: "🥉"
      };

      return (
        <section id="center" className="sala-guesser">
          <header className="cabecera-sala">
            <h1>GUESSER</h1>

            <div className="informacion-sala">
              <span>
                Sala: <strong>{sala.codigo}</strong>
              </span>

              {sala.estado === "en espera" && (
                <div className="acciones-compartir">
                  <button onClick={copiarCodigo}>
                    📋 Copiar código
                  </button>

                  <button onClick={copiarEnlace}>
                    🔗 Copiar enlace
                  </button>
                </div>
              )}

              {mensajeCopia && (
                <span className="mensaje-copia" role="status">
                  ✓ {mensajeCopia}
                </span>
              )}
            </div>
          </header>
          {sala.estado === "en partida" ? (
            <article className="tarjeta-turno">

              <div className="datos-turno">
                <span>
                  Ronda: {sala.ronda} / {sala.total_rondas}
                </span>

                <span>
                  Turno: {sala.turno} / {sala.total_turnos}
                </span>
              </div>
              <Temporizador
                tiempoLimite={sala.tiempo_limite}
                horaServidor={sala.hora_servidor}
                duracion={sala.duracion_fase}
              />
              {sala.fase === "preguntas" &&
                jugadorActivo &&
                !jugadorActivo.conectado && (
                  <div className="aviso-desconexion">
                    <strong>⚠️ Jugador desconectado</strong>

                    <p>
                      Esperando la reconexión de {jugadorActivo.nombre}.
                    </p>

                    <p>
                      Si no regresa en 15 segundos, se saltará su turno.
                    </p>
                  </div>
              )}
              {sala.fase === "resultado" ? (
              <div className="resultado-turno">

                {sala.resultado?.tipo === "tiempo_agotado" ? (
                  <>
                    <h2>Tiempo agotado!</h2>

                    <p>
                      {esMiTurno
                        ? "No lograste adivinar tu personaje."
                        : `${jugadorActivo?.nombre} no logró adivinar.`}
                    </p>

                    <strong>+0 puntos</strong>
                  </>
                ) : (
                  <>
                    <h2 className={
                      sala.resultado?.acierto
                        ? "resultado-correcto"
                        : "resultado-incorrecto"
                    }>
                      {sala.resultado?.acierto
                        ? "¡Acertó!"
                        : "Falló"}
                    </h2>

                    <p>
                      {sala.resultado?.acierto
                        ? `${jugadorActivo?.nombre} adivinó su personaje.`
                        : `${jugadorActivo?.nombre} no obtuvo la mayoría necesaria.`}
                    </p>

                    <p>
                      {sala.resultado?.votos_si} votos a favor
                    </p>

                    <p>
                      {sala.resultado?.votos_no} votos en contra
                    </p>
                    <strong className={
                      sala.resultado?.acierto
                      ? "puntos-ganados"
                      : "puntos-perdidos"
                    }>
                      +{sala.resultado?.puntos ?? 0}
                      {sala.resultado?.puntos === 1 ? " punto": " puntos"}
                    </strong>
                  </>
                )}

              </div>
            ) : (
              <h2>
                {esMiTurno
                  ? "¡Es tu turno!"
                  : `Turno de ${jugadorActivo?.nombre ?? "..."}`}
              </h2>
            )}

            {jugadorActivo && sala.fase !== "resultado" && (
              <>
                <div className="retrato-turno">
                  {esMiTurno ? (
                    <span>?</span>
                  ) : (
                    jugadorActivo.personaje && (
                      <ImagenPersonaje
                        key={`${sala.ronda}-${jugadorActivo.id}`}
                        codigo={sala.codigo}
                        jugadorId={jugadorActivo.id}
                        token={token}
                        ronda={sala.ronda}
                      />
                    )
                  )}
                </div>
                  <strong className="identidad-turno">
                    {esMiTurno
                      ? "¿Quién soy?"
                      : jugadorActivo.personaje?.nombre}
                  </strong>
                  {sala.fase === "preguntas" && (
                    <>
                      <p>
                        {esMiTurno
                          ? "Haz preguntas para descubrir tu personaje."
                          : "Ayuda al jugador a descubrir su identidad."}
                      </p>
                      {esMiTurno && (
                        <button
                          className="boton-acierto"
                          onClick={solicitarAcierto}
                          disabled={sala.solicitudes_restantes <= 0}
                        >
                          Creo que le achunté ({sala.solicitudes_restantes}/{sala.max_solicitudes})
                        </button>
                      )}
                    </>
                  )}
                  {sala.fase === "votacion" && (
                    <div className='panel-votacion'>
                      <h3>Votacion en curso</h3>
                      <p>
                        {esMiTurno
                          ? "Esperando la votacion de los demas jugadores."
                          : `${jugadorActivo.nombre} cree que le achuntó.`
                        }
                      </p>
                      <p className='contador-votos'>
                        Votos recibidos: {sala.cantidad_votos} / {sala.jugadores.length - 1}
                      </p>
                      {esMiTurno && sala.solicitudes_restantes > 0 && (
                        <button
                          className="boton-cancelar"
                          onClick={cancelarAcierto}
                        >
                          ↩ Cancelar solicitud
                        </button>
                      )}

                      {esMiTurno && sala.solicitudes_restantes === 0 && (
                        <p>Última solicitud. No se puede cancelar.</p>
                      )}
                      {!esMiTurno && !sala.ya_voto && (
                        <div className='botones-votacion'>
                          <button
                            className='voto-si'
                            onClick={() => votarAcierto(true)}
                          >
                            Si, le achuntó!
                          </button>
                          <button
                            className='voto-no'
                            onClick={() => votarAcierto(false)}
                          >
                            No, no le achuntó.
                          </button>
                        </div>
                      )}
                      {!esMiTurno && sala.ya_voto && (
                            <p className="voto-registrado">
                              ✓ Tu voto ha sido registrado.
                            </p>
                          )}
                    </div>
                  )}
                </>
              )}

            </article>
            ) : sala.estado === "finalizada" ? (
              <article className="tarjeta-turno ranking-final">
                <h2>🏆 Partida finalizada</h2>

                <p>
                  Rondas jugadas: {sala.ronda}
                </p>

                {ganadores.length === 1 && (
                  <h3 className='texto-ganador'>
                    🎉 ¡{ganadores[0].nombre} ha ganado!
                  </h3>
                )}
              {ganadores.length > 1 && (
                <>
                  <h3 className='texto-ganador'>
                    ¡Empate!
                  </h3>
                  <p>
                    {ganadores.map(jugador => jugador.nombre).join(", ")}
                  </p>
                </>
              )}
              <h3>Clasificacion final</h3>
              <div className='lista-ranking'>
                {ranking.map(jugador => (
                  <div
                    key={jugador.id}
                    className={`fila-ranking puesto-${jugador.posicion}`}
                  >
                    <span className='posicion-ranking'>
                      {medallas[jugador.posicion] ?? `${jugador.posicion}.°`}
                    </span>
                    <span className='nombre-ranking'>
                      {jugador.nombre}
                      {jugador.id === jugadorId && " (Tú)"}
                    </span>

                    <strong className='puntaje-ranking'>
                      {jugador.puntaje} pts
                    </strong>
                  </div>
                ))}
              </div>
              </article>
            ) : (
              <>
                <h2>Sala de espera</h2>

                <section className="panel-colecciones">
                  <h3>🎲 Colecciones de personajes</h3>

                  <p className="descripcion-colecciones">
                    {sala.anfitrion_id === jugadorId
                      ? "Selecciona una o más colecciones para la partida."
                      : "Colecciones seleccionadas por el anfitrión."}
                  </p>

                  <div className="lista-colecciones">
                    {sala.colecciones_disponibles.map(coleccion => {
                      const seleccionada = sala.colecciones.includes(
                        coleccion.id
                      );

                      return (
                        <button
                          key={coleccion.id}
                          className={`tarjeta-coleccion ${
                            seleccionada ? "coleccion-activa" : ""
                          }`}
                          onClick={() => cambiarColeccion(coleccion.id)}
                          disabled={
                            sala.anfitrion_id !== jugadorId ||
                            cambiandoColecciones
                          }
                          aria-pressed={seleccionada}
                        >
                          <span className="icono-coleccion">
                            {coleccion.icono}
                          </span>

                          <strong>{coleccion.nombre}</strong>

                          <span className="cantidad-coleccion">
                            {coleccion.cantidad} personajes
                          </span>

                          <span className="estado-coleccion">
                            {seleccionada ? "✓ Seleccionada" : "Sin seleccionar"}
                          </span>
                        </button>
                      );
                    })}
                  </div>

                  <p className="total-personajes">
                    Personajes disponibles: {sala.cantidad_personajes}
                  </p>

                  {sala.cantidad_personajes < sala.jugadores.length && (
                    <p className="error">
                      No hay suficientes personajes para todos los jugadores.
                      Selecciona más colecciones.
                    </p>
                  )}
                </section>
              </>
            )}
          {sala.estado !== "finalizado" && (
          <section className="participantes">
            <h3>Jugadores: {sala.jugadores.length}/10</h3>

            <ul>
              {sala.jugadores.map(jugador => {

                const activo =
                  sala.estado === "en partida" &&
                  jugador.id === sala.jugador_activo_id;

                return (
                  <li
                    key={jugador.id}
                    className={activo ? "fila-activa" : ""}
                  >

                    <span className="nombre-jugador">
                      {jugador.conectado ? "🟢" : "🔴"}
                      {" "}{jugador.nombre}
                      {jugador.id === sala.anfitrion_id && " 👑"}
                      {jugador.id === jugadorId && " (Tú)"}
                    </span>

                    <span className="estado-jugador">
                      {!jugador.conectado
                        ? "Desconectado"
                        : sala.estado === "finalizada"
                          ? "Finalizado"
                          : activo && sala.fase === "resultado"
                            ? "Turno terminado"
                            : activo && sala.fase === "votacion"
                              ? "En votacion"
                              : activo
                                ? "Adivinando"
                                : sala.estado === "en partida"
                                  ? "Esperando"
                                  : "Conectado"}
                    </span>

                    <strong className="puntaje-jugador">
                      {jugador.puntaje} pts
                    </strong>
                    {sala.anfitrion_id === jugadorId &&
                      jugador.id !== jugadorId &&
                      jugador.conectado && (
                        <button
                          className="boton-ceder"
                          onClick={() => cederAnfitrion(jugador)}
                          title="Ceder rol de anfitrión"
                        >
                          👑 Ceder rol
                        </button>
                    )}
                  </li>
                );
              })}
            </ul>

          </section>
        )}
          {sala.anfitrion_id === jugadorId &&
          sala.estado === "en espera" && (
            <button
              onClick={iniciarPartida}
              disabled={
                sala.jugadores.length < 2 ||
                sala.jugadores.some(jugador => !jugador.conectado) ||
                sala.cantidad_personajes < sala.jugadores.length ||
                sala.colecciones.length === 0 ||
                cambiandoColecciones
              }
            >
              Iniciar partida
            </button>
          )}
          {sala.anfitrion_id === jugadorId &&
            sala.estado === "en partida" && (
              <button
                className='boton-finalizar'
                onClick={finalizarPartida}
              >
                Finalizar partida
              </button>
            )}
          <button onClick={salirSala}>Salir de la sala</button>
          {sala.estado !== "finalizada" && (
            <SelectorEmoji enviarEmoji={enviarEmoji}/>
          )}
          {emojis.map(e => (
            <div
              key={e.id}
              className="emoji-flotante"
              style={{ left: `${e.x}%` }}
              onAnimationEnd={() =>
                setEmojis(prev => prev.filter(items => items.id !== e.id))
              }
              >
                <span>{e.emoji}</span>
                <small>{e.nombre}</small>
              </div>
          ))}
          {error && <p className="error">{error}</p>}
        </section>
      );
    }

    return (
      <section id="center">
        <h1>GUESSER</h1>
        <h2>¿Quién soy?</h2>

        <input type="text" placeholder="Tu nombre" maxLength={24} value={nombre} onChange={(e) => setNombre(e.target.value)} />
        <button onClick={crearSala}>Crear sala</button>
        <hr/>
        <input type="text" placeholder="Código de sala" maxLength={4} value={codigo} onChange={(e) => setCodigo(e.target.value.toUpperCase())} />
        <button onClick={unirseSala}>Unirse a sala</button>
        {error && <p>{error}</p>}
      </section>
    );
}

export default App;
