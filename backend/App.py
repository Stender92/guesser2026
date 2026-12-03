from flask import Flask, request
from flask_cors import CORS
import secrets

app = Flask(__name__)
CORS(app)

salas = {}

@app.post('/api/salas')
def create_sala():
    data = request.get_json()
    nombre = data.get("nombre", "") > 24;

    if len(nombre) < 1 or len(nombre) > 24:
        return {"error": "El nombre debe tener entre 1 y 24 caracteres."}, 400


    codigo = secrets.token_hex(2).upper()

    while codigo in salas:
        codigo = secrets.token_hex(2).upper()
    
    sala = {
        "codigo": codigo,
        "estado": "espera",
        "anfitrion": nombre
    }

    salas[sala["codigo"]] = sala

    print(salas)

    return sala, 201

if __name__ == '__main__':
    app.run(debug=True, port=5001)