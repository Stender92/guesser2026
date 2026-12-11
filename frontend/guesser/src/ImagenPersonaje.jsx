import { useState, useEffect } from 'react';

function ImagenPersonaje({ codigo, jugadorId, token, ronda }) {
    const [imagen, setImagen] = useState(null);
    const [error, setError] = useState(false);

    useEffect(() => {
        const controlador = new AbortController();
        let urlTemporal = null;

        setImagen(null);
        setError(false);

        async function cargarImagen(){
            try {
                const respuesta = await fetch(
                    `/api/salas/${codigo}/jugadores/${jugadorId}/imagen`,
                    {
                        headers: {
                            'Authorization': `Bearer ${token}`
                        },
                        signal: controlador.signal
                    }
                );

                if (!respuesta.ok) {
                    throw new Error(`No se pudo cargar la imagen. HTTP ${respuesta.status}`)
                }

                const blob = await respuesta.blob();

                if (controlador.signal.aborted){
                    return;
                }

                urlTemporal = URL.createObjectURL(blob);
                setImagen(urlTemporal);
            } catch(error) {
                if(error.name !== "AbortError") {
                    console.error(error);
                    setError(true);
                }
            }
        }
        cargarImagen();

        return() => {
            controlador.abort();
            if(urlTemporal) {
                URL.revokeObjectURL(urlTemporal)
            }
        };
    }, [codigo, jugadorId, token, ronda]);

    if(error) {
        return <p>Imagen no disponible.</p>
    }

    if (!imagen) {
        return <p>Cargando imagen...</p>
    }

    return (
        <img
            src={imagen}
            alt="Personaje asignado"
            width={150}
            height={150}
            style={{ objectFit: "contain" }}
        />
    );
}

export default ImagenPersonaje;