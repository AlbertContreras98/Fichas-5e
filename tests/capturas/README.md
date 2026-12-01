# Capturas

Aquí van las capturas de la prueba «Repaso con capturas» (fase 4). Las imágenes no se suben a git: se regeneran cuando hagan falta.

```sh
python3 -m http.server 8777   # desde la raíz del repo, en segundo plano
node tests/capturas.js        # los cuatro modos (unos 10 minutos)
node tests/capturas.js --modo=movil,pc   # solo algunos: movil, pc, movil-oscuro, pc-oscuro
```

Cada modo deja sus capturas en su carpeta (`movil/`, `pc/`, `movil-oscuro/`, `pc-oscuro/`), numeradas en el orden del recorrido. `-entera` es la página entera y `-ventana-entera`, la ventana entera cuando no cabe en la pantalla. El informe de la consola dice lo que el guion detecta solo (scroll horizontal, cosas que se salen del ancho, textos cortados, NaN/undefined/null, botones bajos en el móvil, avisos que tapan botones, contraste y errores de consola).
