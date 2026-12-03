from flask import Flask, request
from flask_cors import CORS
import secrets

app = Flask(__name__)
CORS(app)

salas = {}

@app.post('/api/salas')
def create_sala():
    data = request.get_json()
    codigo=secrets.token_hex(2).upper()

    while codigo in salas:
        codigo = secrets.token_hex(2).upper()
    
    sala = {
        "codigo": codigo,
        "estado": "espera",
        "anfitrion": data.get("nombre"),
    }

    salas[sala["codigo"]] = sala

    print(salas)

    return sala, 201

if __name__ == '__main__':
    app.run(debug=True, port=5001)