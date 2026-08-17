# Cockpit Duo v2

Gioco web cooperativo per 2 giocatori pensato per riprodurre **il più fedelmente possibile il flusso e le decisioni di un gioco di atterraggio cooperativo con Pilota/Copilota e dadi nascosti**, usando però nome, interfaccia, testi e grafica originali.

> Progetto fan non ufficiale. Non contiene scansioni, artwork, logo o testo del regolamento di Sky Team. I tracciati sono ricostruzioni digitali originali che mantengono pressione, traffico, curve e difficoltà degli scenari senza riprodurre le plance stampate.

## Versione 2

- stanza privata con codice di 5 caratteri;
- Pilota e Copilota sincronizzati in tempo reale con Socket.IO;
- 4 dadi privati a testa;
- briefing prima del lancio e silenzio durante il piazzamento;
- turni alternati e primo giocatore alternato;
- 7 round con round finale di atterraggio;
- Asse e Motori obbligatori ogni round;
- Radio, Carrello, Flap, Freni e Concentrazione/Caffè;
- carrello attivabile in qualsiasi ordine;
- flap e freni in ordine;
- soglie aerodinamiche persistenti;
- traffico e collisioni;
- holding pattern se si raggiunge la pista in anticipo;
- rilanci condivisi;
- verifica automatica di tutte le condizioni di atterraggio;
- riconnessione tramite token salvato nel browser;
- interfaccia responsive per telefono e PC.

### 21 profili di scenario / 11 aeroporti

Sono presenti profili per YUL, LHR, HND, OSL, ATL, PRG, TGU, GIG, KEF, KUL e PBH, distribuiti su difficoltà Routine, Eccezionale, Élite ed Eroica.

I tracciati grafici e la posizione esatta di traffico/curve sono **ricostruzioni originali**, non copie delle strisce fisiche.

### Moduli avanzati

- dado traffico;
- curve della rotta;
- carburante;
- perdita di carburante;
- tirocinante;
- vento;
- tempo reale (60 secondi);
- freni ghiacciati.

### Abilità speciali

- Lavoro di squadra;
- Sincronizzazione;
- Padronanza;
- Controllo;
- Anticipazione;
- Adattamento.

Gli scenari che richiedono abilità obbligano a sceglierne il numero previsto prima di creare la stanza.

## Avvio locale

Richiede Node.js 18 o superiore.

```bash
npm install
npm start
```

Poi apri `http://localhost:3000` su due browser/dispositivi.

## Pubblicazione su Render

1. Crea un repository GitHub e carica i file di questa cartella.
2. Su Render scegli **New → Web Service** e collega il repository.
3. Runtime/Environment: **Node**.
4. Build Command: `npm install`.
5. Start Command: `npm start`.
6. Pubblica e condividi l'URL con l'altro giocatore.

Non serve un database: le stanze vivono nella memoria del server. Se il servizio viene riavviato, le partite in corso vengono perse.

## Controllo sintassi

```bash
npm run check
```
