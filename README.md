# GUESSER 2026

## ¿Quién soy?

Juego multijugador en tiempo real desarrollado para el Taller de
Desarrollo de Aplicaciones 2026.

## Características

- Creación de salas privadas mediante códigos de cuatro caracteres.
- Partidas de 2 a 10 jugadores.
- Comunicación en tiempo real mediante WebSockets.
- Envío de pistas mediante emojis.
- Turnos aleatorios y rondas automáticas.
- Tiempo de preguntas configurable por el anfitrión.
- Sistema de votaciones por mayoría.
- Cancelación de solicitudes de acierto.
- Sistema de puntuación y clasificación final.
- Detección de empates.
- Transferencia del rol de anfitrión.
- Recuperación de sesión y reconexión.
- Invitaciones mediante enlaces.
- Protección de la identidad del jugador activo.
- Interfaz adaptable a dispositivos móviles.

## Colecciones disponibles

| Colección | Personajes |
|---|---:|
| Videojuegos | 40 |
| Series y TV | 40 |
| Marvel/DC | 40 |
| Total | 120 |

El anfitrión puede seleccionar una o varias colecciones antes de
comenzar la partida.

## Tecnologías

### Frontend

- React
- Vite
- JavaScript
- CSS
- Socket.IO Client
- Emoji Picker Element

### Backend

- Python
- Flask
- Flask-SocketIO
- Flask-CORS
- Emoji
- Gunicorn (despliegue)

## Instalación y ejecución local

### 1. Clonar el repositorio

```bash
git clone https://github.com/Stender92/guesser2026.git
cd guesser2026
```

### 2. Preparar el backend

Desde PowerShell en Windows:

```powershell
cd backend
py -m venv .venv
.\.venv\Scripts\Activate.ps1
py -m pip install -r requirements.txt
```

### 3. Ejecutar el juego

```powershell
py App.py
```

Abrir en el navegador:

http://localhost:5001

El proyecto incluye el frontend compilado dentro de backend/dist,
por lo que puede ejecutarse directamente desde Flask.

## Desarrollo del frontend

Para modificar el frontend, mantener el backend en ejecución y abrir
otra terminal desde la raíz del repositorio.

```powershell
cd frontend/guesser
npm ci
npm run dev
```

Abrir en el navegador:

http://localhost:5173

### Compilar el frontend

```powershell
npm run build
```

Después de compilar, copiar el contenido de frontend/guesser/dist
a backend/dist para actualizar la versión servida por Flask.

## Instrucciones del juego

1. Introducir un nombre y crear una sala.
2. Compartir el código o enlace con los demás participantes.
3. Seleccionar las colecciones y el tiempo de preguntas.
4. Iniciar la partida cuando todos estén conectados.
5. El jugador activo debe descubrir su personaje.
6. Los demás participantes pueden proporcionar pistas.
7. Cuando el jugador crea conocer su identidad, solicita una votación.
8. Los demás jugadores votan para validar el acierto.
9. Si obtiene la mayoría necesaria, recibe un punto.
10. Al finalizar la partida se muestra la clasificación final.

## Configuración de las partidas

- Rondas por partida: 3.
- Tiempo de preguntas: 30, 60, 90, 120, 180 o 300 segundos.
- Tiempo de votación: 15 segundos.
- Visualización de resultados: 5 segundos.
- Solicitudes máximas por turno: 3.
- Tiempo de tolerancia ante desconexiones: 15 segundos.

## Consideraciones

Las salas y partidas se almacenan en memoria.

Al reiniciar el servidor se eliminan las partidas existentes.

La recuperación de sesión requiere conservar las credenciales
almacenadas en el mismo perfil del navegador.

Taller de Desarrollo de Aplicaciones 2026.

Proyecto desarrollado con fines educativos.
