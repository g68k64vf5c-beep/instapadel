# InstaPadel

Dal video della partita al reel degli highlight, senza montare niente a mano.

1. Registri la partita col telefono attaccato al vetro.
2. Sull'orologio (Amazfit GTR 3) tocchi **CLIP** dopo ogni bel punto.
3. A fine partita premi **FINE** due volte: l'orologio mostra un QR con i tuoi tocchi. Lo inquadri col telefono che sta ancora registrando.
4. Apri il sito, scegli il video: la pagina trova il QR, calcola quando hai toccato CLIP e monta il reel. Tutto avviene sul telefono, il video non viene caricato da nessuna parte.

## Cosa c'è qui

| Cartella | Cosa |
| --- | --- |
| [`docs/`](docs/index.html) | Il sito (una sola pagina HTML), pubblicato con GitHub Pages |
| [`padelclip-watch/`](padelclip-watch/) | L'app per l'orologio (Zepp OS 1.0, GTR 3) |

## App orologio

Serve la [Zeus CLI](https://docs.zepp.com/docs/guides/tools/cli/) di Zepp:

```sh
npm install -g @zeppos/zeus-cli
cd padelclip-watch
zeus build     # crea il pacchetto in dist/
zeus preview   # QR da inquadrare con l'app Zepp (modalità sviluppatore)
```
