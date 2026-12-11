# Ricettario: come pubblicarlo e installarlo

L'app è fatta solo di file statici e gira tutta nel browser del telefono.
Non usa server, account o AI. Le ricette restano salvate sul telefono.

## 1. Pubblicarla gratis su GitHub Pages (una volta sola, da PC)

1. Crea un account su https://github.com, se non ce l'hai.
2. In alto a destra tocca **+ → New repository**.
   - Nome: `ricettario`
   - Visibilità: **Public** (GitHub Pages gratuito richiede un repository pubblico. Il codice è pubblico, le ricette no: restano sul telefono.)
   - Premi **Create repository**.
3. Nella pagina del repository vuoto, clicca **uploading an existing file**.
   Trascina **tutto il contenuto** di questa cartella, compresa la cartella `icons`, e premi **Commit changes**.
   (La cartella `sorgente` è facoltativa: serve solo per modificare il parser.)
4. Vai su **Settings → Pages**.
   In "Branch" scegli `main` e la cartella `/ (root)`, poi premi **Save**.
5. Dopo uno o due minuti l'app è online all'indirizzo
   `https://TUO-NOME-UTENTE.github.io/ricettario/`

## 2. Installarla sul telefono Android

1. Apri l'indirizzo qui sopra con **Chrome**.
2. Menu **⋮ → Aggiungi a schermata Home → Installa**.
3. Da ora è un'icona come le altre app e funziona anche offline.

## 3. Usarla con Instagram

- **Modo base:** sul post, tieni premuta la didascalia, scegli **Copia**, apri Ricettario, tocca **+** e poi **Incolla dagli appunti**. Infine **Analizza → controlla → Salva**.
- **Dal tasto Condividi:** se l'app è installata, compare tra le app di condivisione di Android.
  Instagram però condivide **solo il link**, non la didascalia. L'app apre "Nuova ricetta" con il link già compilato: tu incolli la didascalia.

## 4. Backup (importante)

Le ricette stanno nella memoria di Chrome del telefono.
Se cancelli i dati di Chrome, disinstalli l'app o cambi telefono, **si perdono**.
Ogni tanto apri **⚙︎ → Esporta backup** e salva il file su Drive o mandalo via mail.
Con **Importa backup** le ricette tornano.

## 5. Aggiornare l'app

Se ricevi file nuovi, ricaricali su GitHub allo stesso modo, sovrascrivendo quelli vecchi.
Il telefono prende la nuova versione al primo avvio con internet.
Le ricette salvate non vengono toccate.

---
Motore per gli ingredienti: recipe-ingredient-parser-v3 (licenza MIT), con regole aggiunte per le didascalie italiane.
Per modificare il parser: `sorgente/parser.js`, poi rigenera `parser.js` con
`npx esbuild sorgente/entry.js --bundle --format=iife --minify --outfile=parser.js`.
