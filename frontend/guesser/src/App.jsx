import { useState } from 'react'
import './App.css'

function App() {
  const [nombre, setNombre] = useState('');
  const [codigo, setCodigo] = useState('');
  const [sala, setSala] = useState(null);
  const [token, setToken] = useState("");
  const [jugadorId, setJugadorId] = useState("");
  const [error, setError] = useState("");

  function guardarSala(datos) {
    const {token, jugador_id, ...datosSala} = datos;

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

    if (sala) {
      return (
        <section id="center">
          <h1>GUESSER</h1>
          <h2>Sala: {sala.codigo}</h2>
          <p>Estado: {sala.estado}</p>
          <h3>Jugadores: {sala.jugadores.length}/10</h3>

          <ul>
            {sala.jugadores.map((jugador) => (
              <li key={jugador.id}>
                {jugador.id}
                {jugador.conectado ? "🟢":"🔴"}
                {" "}{jugador.nombre}
                {jugador.id === sala.anfitrion_id && "👑"}
                {jugador.id === jugadorId && " (Tú)"}
              </li>
                ))}
          </ul>

          <button onClick={actualizarSala}>Actualizar sala</button>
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
