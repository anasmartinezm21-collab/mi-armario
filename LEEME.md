# Mi armario · fase 1 (sin IA, costo $0)

Página web instalable que funciona sin internet. Tus datos se guardan solo en tu dispositivo (IndexedDB).

## Probarla en tu computador
1. Descomprime la carpeta.
2. En una terminal, dentro de la carpeta: `python3 -m http.server 8765`
3. Abre http://localhost:8765 en Chrome, Edge o Safari.
(Abrir index.html con doble clic no funciona: el navegador necesita servirla por http.)

## Primer uso
1. Pantalla de bienvenida → "Importar carga inicial" → elige `carga-inicial-armario.json`.
   Entran tus 77 prendas superiores, tus pantalones y las 77 combinaciones de "Blanco" como **pendientes**. No entra ningún uso.
2. Crea el semestre (fechas de inicio y fin).
3. Combinar → Revisar: aprueba, descarta o deja para después.
4. Plan → Generar mis outfits.

## Publicarla gratis (para instalarla en el celular)
Instalar en el celular requiere una dirección https. Opción gratuita: GitHub Pages (repositorio público).
El código no contiene tus prendas; el archivo de carga inicial NO se sube.
En iPhone: abre la dirección en Safari → Compartir → Agregar a inicio.

## Copias de seguridad
Más → Copias: exportar JSON (copia completa) o CSV (para leer en hojas de cálculo).
Para pasar tus datos a otro dispositivo: exporta en uno e importa en el otro.
La app guarda copias internas antes de cada cambio delicado (importar, nuevo semestre, borrar), hasta 12.
Si borras los datos del navegador se borra el armario: exporta cada semana.

## Pruebas
`npm install` y luego `npm test` (30 pruebas de reglas y base de datos).

Fuente Cormorant Garamond: licencia SIL Open Font License.
