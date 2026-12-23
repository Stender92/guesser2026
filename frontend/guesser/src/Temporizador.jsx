import { useState, useEffect } from 'react';

function Temporizador({
  tiempoLimite,
  horaServidor,
  duracion
}) {
  const restante = Date.parse(tiempoLimite) - Date.parse(horaServidor);
  const valido = Number.isFinite(restante) && duracion > 0;

  const [segundos, setSegundos] = useState(() =>
    valido ? Math.max(0, Math.ceil(restante / 1000)) : 0
  );

  useEffect(() => {
    if (!valido) return;

    const fin = performance.now() + restante;

    const intervalo = setInterval(() => {
      const tiempo = Math.ceil((fin - performance.now()) / 1000);

      setSegundos(Math.max(0, tiempo));

      if (tiempo <= 0) {
        clearInterval(intervalo);
      }
    }, 250);

    return () => clearInterval(intervalo);
  }, [restante, valido]);

  if (!valido) return null;

  const minutos = Math.floor(segundos / 60);
  const segundosRestantes = segundos % 60;
  const porcentaje = Math.min(
    100,
    (segundos / duracion) * 100
  );

  return (
    <div className="temporizador">

      <div className="temporizador-info">
        <span>Tiempo restante</span>

        <strong
          className={segundos <= 10 ? "tiempo-critico" : ""}
        >
          {String(minutos).padStart(2, "0")}:
          {String(segundosRestantes).padStart(2, "0")}
        </strong>
      </div>

      <div className="barra-tiempo">
        <div
          className={`progreso-tiempo ${
            segundos <= 10 ? "progreso-critico" : ""
          }`}
          style={{ width: `${porcentaje}%` }}
        />
      </div>

    </div>
  );
}

export default Temporizador;