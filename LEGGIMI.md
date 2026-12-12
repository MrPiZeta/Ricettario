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
   Trascina **tutto il contenuto** di questa cartella, comprese le cartelle `icons` e `ocr`, e premi **Commit changes**.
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

L'app Instagram non permette di copiare le didascalie, quindi si passa dagli screenshot:

1. Sul post tocca **altro** per vedere tutta la didascalia e fai uno **screenshot** (due, se è lunga).
2. **Dalla Galleria:** apri lo screenshot → **Condividi → Ricettario**.
   **Oppure dall'app:** **+** → **Da screenshot** → scegli le immagini.
3. L'app legge il testo da sola. Togli le righe che non c'entrano (nome utente, like…), poi **Analizza → controlla → Salva**.

La prima lettura scarica circa 5 MB (il motore e il dizionario italiano). Dopo funziona anche senza internet.
Se hai il testo da un'altra parte (sito, messaggio), **Incolla** funziona come prima.

## 4. Backup (importante)

Le ricette stanno nella memoria di Chrome del telefono.
Se cancelli i dati di Chrome, disinstalli l'app o cambi telefono, **si perdono**.
Ogni tanto apri **⚙︎ → Esporta backup** e salva il file su Drive o mandalo via mail.
Con **Importa backup** le ricette tornano.

## 5. Aggiornare l'app

Se ricevi file nuovi, nel repository fai **Add file → Upload files** e trascina di nuovo tutto il contenuto della cartella: GitHub sostituisce i file con lo stesso nome.
Il telefono prende la nuova versione al primo avvio con internet.
Le ricette salvate non vengono toccate.

---
Motore per gli ingredienti: recipe-ingredient-parser-v3 (licenza MIT), con regole aggiunte per le didascalie italiane.
Lettura degli screenshot: Tesseract.js (licenza Apache 2.0), file nella cartella `ocr`.
Per modificare il parser: `sorgente/parser.js`, poi rigenera `parser.js` con
`npx esbuild sorgente/entry.js --bundle --format=iife --minify --outfile=parser.js`.
