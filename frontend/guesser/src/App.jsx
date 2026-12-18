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
  const [codigo, setCodigo] = useState('');
  const [sala, setSala] = useState(null);
  const [token, setToken] = useState("");
  const [jugadorId, setJugadorId] = useState("");
  const [error, setError] = useState("");
  const [emojis, setEmojis] = useState([]);

  function guardarSala(datos) {
    const {token, jugador_id, ...datosSala} = datos;

    sessionStorage.setItem("guesser_sesion", JSON.stringify({
      codigo: datosSala.codigo,
      token: token,
      jugador_id: jugador_id
    }));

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

    async function unirseSala() {
      setError("");

      try {
        const respuesta = await fetch(`/api/salas/${codigo.trim().toUpperCase()}/jugadores`, {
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
          sessionStorage.removeItem("guesser_sesion");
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

      return (
        <section id="center" className="sala-guesser">
          <header className="cabecera-sala">
            <h1>GUESSER</h1>
            <span>
              Sala: <strong>{sala.codigo}</strong>
            </span>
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
              {sala.fase === "resultado" ? (
                <div className="resultado-turno">
                  <h2>⏰ Tiempo agotado</h2>

                  <p>
                    {esMiTurno
                      ? "No lograste adivinar tu personaje."
                      : `${jugadorActivo?.nombre} no logró adivinar.`}
                  </p>

                  <strong>+0 puntos</strong>
                </div>
              ) : (
                <h2>
                  {esMiTurno
                    ? "🎯 ¡Es tu turno!"
                    : `🎯 Turno de ${jugadorActivo?.nombre ?? "..."}`}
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

                  <p>
                    {esMiTurno
                      ? "Haz preguntas para descubrir tu personaje."
                      : "Ayuda al jugador a descubrir su identidad."}
                  </p>
                </>
              )}

            </article>
            ) : sala.estado === "finalizada" ? (
              <article className="tarjeta-turno">
                <h2>🏆 Partida finalizada</h2>

                <p>
                  Rondas jugadas: {sala.ronda}
                </p>

                <p>
                  Gracias por jugar a GUESSER.
                </p>
              </article>
            ) : (
              <h2>Sala de espera</h2>
            )}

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
                            : activo
                              ? "Adivinando"
                              : sala.estado === "en partida"
                                ? "Esperando"
                                : "Conectado"}
                    </span>

                    <strong className="puntaje-jugador">
                      {jugador.puntaje} pts
                    </strong>

                  </li>
                );
              })}
            </ul>

          </section>
          {sala.anfitrion_id === jugadorId &&
          sala.estado === "en espera" && (
            <button 
            onClick={iniciarPartida} 
            disabled={sala.jugadores.length < 2 || sala.jugadores.some(jugador => !jugador.conectado)
            }
            >Iniciar partida</button>
          )}
          <button onClick={salirSala}>Salir de la sala</button>
          <SelectorEmoji enviarEmoji={enviarEmoji}/>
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
