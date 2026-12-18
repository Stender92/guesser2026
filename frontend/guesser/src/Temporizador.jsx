import { useState, useEffect } from 'react';

function Temporizador({
  tiempoLimite,
  horaServidor,
  duracion
}) {
    const [segundos, setSegundos] = useState(0);
    
    useEffect (() => {
        if (!tiempoLimite || !horaServidor || !duracion) {
            setSegundos(0);
            return;
        }

        const limite = new Date(tiempoLimite).getTime();
        const servidor = new Date(horaServidor).getTime();
        const restante = limite - servidor;
        const inicio = performance.now();

        function actualizarTiempo(){
            const trasncurrido = performance.now() - inicio;
            const tiempo = Math.max(
                0,
                Math.ceil((restante - trasncurrido) / 1000)
            );
            setSegundos(tiempo);
        }

        actualizarTiempo();
        const intervalo = setInterval(actualizarTiempo, 250);

        return () => clearInterval(intervalo);
    }, [tiempoLimite, horaServidor, duracion]);

    if (!tiempoLimite || !duracion) {
        return null;
    }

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