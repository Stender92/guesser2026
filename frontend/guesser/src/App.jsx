import { useState, useEffect } from 'react'
import './App.css'
import ImagenPersonaje from './ImagenPersonaje';

function App() {
  const [nombre, setNombre] = useState('');
  const [codigo, setCodigo] = useState('');
  const [sala, setSala] = useState(null);
  const [token, setToken] = useState("");
  const [jugadorId, setJugadorId] = useState("");
  const [error, setError] = useState("");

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
      if (!sala?.codigo || !token) {
        return;
      }

      const intervalo = setInterval(() => {
        actualizarSala();
      }, 3000);

      return () => {clearInterval(intervalo);
    }; }, [sala?.codigo, token]);

    if (sala) {
      return (
        <section id="center">
          <h1>GUESSER</h1>
          <h2>Sala: {sala.codigo}</h2>
          <p>Estado: {sala.estado}</p>
          {sala.estado === "en partida" && (
            <p>Ronda: {sala.ronda}</p>
          )}
          <h3>Jugadores: {sala.jugadores.length}/10</h3>

          <ul>
            {sala.jugadores.map((jugador) => (
              <li key={jugador.id}>
                {jugador.id}
                {jugador.conectado ? "🟢":"🔴"}
                {" "}{jugador.nombre}
                {jugador.id === sala.anfitrion_id && "👑"}
                {jugador.id === jugadorId && " (Tú)"}
                {sala.estado === "en partida" && (
                  <div>
                    {jugador.id === jugadorId ? (
                      <>
                        <div style={{ 
                          fontSize:"100px",
                          lineHeight:"150px",
                          height:"150px",
                          width:"150px",
                          margin: "0 auto",
                          textAlign: "center"
                          }}>?</div>
                        <p>Personaje desconocido</p>
                      </>
                    ) : (
                      jugador.personaje && (
                        <>
                          <ImagenPersonaje
                            codigo={sala.codigo}
                            jugadorId={jugador.id}
                            token={token}
                            ronda={sala.ronda}
                          />
                          <p>{jugador.personaje.nombre}</p>
                        </>
                      )
                    )}
                  </div>
                )}
              </li>
                ))}
          </ul>
          {sala.anfitrion_id === jugadorId &&
          sala.estado === "en espera" && (
            <button 
            onClick={iniciarPartida} 
            disabled={sala.jugadores.length < 2 || sala.jugadores.some(jugador => !jugador.conectado)
            }
            >Iniciar partida</button>
          )}
          {sala.anfitrion_id === jugadorId &&
          sala.estado === "en partida" && (
            <button
            onClick={nuevaRonda}
            disabled={
              sala.jugadores.length < 2 ||
              sala.jugadores.some(jugador => !jugador.conectado)
            }
            >Nueva ronda</button>
          )}
          <button onClick={salirSala}>Salir de la sala</button>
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
