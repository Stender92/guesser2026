import { useEffect,useRef,useState } from "react";
import 'emoji-picker-element';
import es from 'emoji-picker-element/i18n/es';

function SelectorEmoji({ enviarEmoji }) {
    const [abierto, setAbierto] = useState(false);
    const selectorRef = useRef(null);

    useEffect(() => {
        if (!abierto || !selectorRef.current) {
            return;
        }
        const selector = selectorRef.current;

        selector.i18n = es;

        function seleccionarEmoji(evento) {
            const simbolo = evento.detail.unicode;

            if(simbolo) {
                enviarEmoji(simbolo);
            }
        }

        selector.addEventListener("emoji-click", seleccionarEmoji);

        return () => {
            selector.removeEventListener("emoji-click", seleccionarEmoji);
        };
    }, [abierto, enviarEmoji]);

    return (
        <div className="contenedor-selector">
            {abierto && (
                <div className="panel-emojis">
                    <div className="encabezado-emojis">
                        <h3>Da una pista a la sala</h3>
                        <button
                            className="cerrar-emojis"
                            onClick={() => setAbierto(false)}
                            aria-label="Cerrar selector de emojis"
                        > X </button>
                    </div>

                    <p>Busca un emoji para enviar una pista.</p>

                    <emoji-picker
                        ref={selectorRef}
                        class="dark"
                        locale="es"
                        data-source="/emojis/es.json"
                    />
                </div>
            )}
            <button className="boton-pista" onClick={() => setAbierto(!abierto)} aria-expanded={abierto}>
                💡 Dar una pista
            </button>
        </div>
    );
}

export default SelectorEmoji;