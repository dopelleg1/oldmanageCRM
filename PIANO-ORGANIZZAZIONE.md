# Piano Organizzazione — nota locale aggiornata (21 dicembre 2026)

Implementazione locale del MVP dopo i due brief del 21/12 (funnel + livelli/date/piano Simone).
In caso di conflitto prevale il brief **livelli**; per la dashboard valgono le precisazioni
Domenico 18:17-18:18 (gruppi non esclusivi, agente vede solo i propri KPI). Nessun commit,
push, deploy, SQL eseguito o scrittura sul Supabase vero. Verifiche solo locali (lint/build,
dev server su porta 3010).

## Dove si trova

- Route: `/piano-organizzazione`, accessibile **solo** ai ruoli `admin` e `super_admin` (decisione Domenico 21/12/2026 21:35). Agente, telemarketing e user vengono reindirizzati da ProtectedRoute.
- Menu: voce Piano Organizzazione nella sidebar dopo Calendario, visibile **solo** ad `admin` e `super_admin`. Nessun link alla pagina nella dashboard agente/telemarketing.
- Telemarketing e agente restano fuori da route/menu; l'agente vede solo i propri KPI, il form giornaliero e lo stato del report nella propria dashboard iniziale. I dati telemarketing sono visti solo dagli admin al livello Telemarketing.
- UI in italiano, shadcn/ui, date-fns con locale `it`, recharts, lucide-react, toast esistente.

## I 5 livelli performance

| Livello | Chi lo vede | Contenuto |
|---|---|---|
| Agenzia | solo admin | Lead telemarketing nuovi, conversioni, potenziali, acquisizioni, clienti, vendite, KPI totali. Pagamenti attesi/incassati e tempi vendita→pagamento: **dal go-live** con `crm_pagamenti`. |
| Telemarketing | solo admin | Lead nuovi settimana, contatti (`data_ultimo_richiamo`, proxy dichiarato), conversioni lead→potenziale, primi appuntamenti (oggi proxy = conversioni; dal go-live con `data_primo_appuntamento`). Studio-level: `agente_id` del telemarketing ignorato per i KPI. |
| Agente | pagina Piano: solo admin in drill-down; agente: solo propri KPI in dashboard | 12 KPI, funnel da Potenziali in poi, 7 contatori manuali, clienti/potenziali propri, report e valutazione. |
| Agente Immobili | pagina Piano: solo admin; agente: proprio segmento in dashboard | Segmento `properties` + potenziali immobiliari. |
| Agente Attività Commerciali | pagina Piano: solo admin; agente: proprio segmento in dashboard | Segmento `commercial_activities` + `potential_tobacconists` + potenziali attività. |

Dashboard agente: propri KPI e soli segmenti assegnati, senza accesso alla pagina Piano Organizzazione.
Niente Agenzia, Telemarketing o confronto tra agenti nella vista agente.
Vista admin: selettore 5 livelli, confronto agenti, confronto segmenti e drill-down.

## Gruppi agente (non esclusivi)

- `src/lib/pianoOrganizzazione.js`: `agentGroupsOf(agent, overrides)` restituisce `[]`,
  `['immobili']`, `['attivita']` oppure entrambi. Legge `gestisce_immobili` e
  `gestisce_attivita_commerciali` da `agents`; in demo legge l'override locale.
  Se non c'è fonte, l'agente è **non classificato**: nessun gruppo dedotto da nome/email.
- `src/pages/PianoOrganizzazionePage.jsx`: scheda admin «Gruppi agenti» con checkbox multiple
  e salvataggio tramite `saveAgentGroups` (Supabase solo se le colonne esistono, altrimenti
  `localStorage` dichiarato).
- Agente con entrambi i gruppi: la sua dashboard mostra entrambi i segmenti; nel totale
  agente i non classificati restano conteggiati a parte e mai sommati due volte.
- SQL preparato (NON eseguito): `alter table public.agents add column ...` per i due flag,
  seed `kpi_targets` per `ambito = 'immobili'` con i valori Excel; `ambito = 'attivita'`
  resta **da definire** con Simone. Rollback aggiornato di conseguenza.

### Mapping segmenti e anti-doppio-conteggio

- `potential_tobacconists` → **Attività Commerciali**.
- `potential_activities` → Attività se categoria/tipologia matcha
  `/tabacch|bar|attivit|commercial|negoz|ristor/i`; Immobili se matcha
  `/immobil|residenz|appartament|casa|villa/i`; altrimenti **Non classificati**.
- `properties` → Immobili; `commercial_activities` → Attività Commerciali.
- Totale Agente = Immobili + Attività + Non classificati. I non classificati hanno conteggio visibile.
- Le conversioni sono tassi, non somme di stadi: un lead convertito non viene sommato anche come cliente.
- I contatori manuali sono solo a livello Agente (il form non chiede il segmento); i derivati sono segmentabili.

## Mappa funnel → KPI e fonte unica

Ogni KPI ha badge UI «Manuale» o «Derivato CRM». Mai manuale + derivato per lo stesso KPI.

| KPI | Fonte | Calcolo odierno (proxy dichiarato) |
|---|---|---|
| Contatti proattivi | Manuale | Form giornaliero. |
| Conversazioni utili | Manuale | Form giornaliero. |
| Lead passati a Potenziali (lead qualificati) | Derivato CRM | Potenziali `activities + tobacconists` con `agente_id` e `created_at` nella settimana. Dal go-live: eventi `lead_convertito_potenziale`. Obiettivo Excel 15 **da ricalibrare con Simone**. |
| Appuntamenti fissati | Derivato CRM | `appointments.start_time` nella settimana (`created_at` non affidabile). Dal go-live anche `data_primo_appuntamento` telemarketing. |
| Appuntamenti svolti | Manuale | Finché `appointments` non ha `esito`. |
| Visite effettuate | Manuale | Finché `appointments` non ha `tipo = visita`. |
| Acquisizioni in conto vendita | Derivato CRM | Nuove `commercial_activities + properties` con `agente_id` e `created_at` nella settimana. Dal go-live: `data_acquisizione`/eventi. |
| Annunci pubblicati/aggiornati | Manuale | Form giornaliero. |
| Proposte presentate | Manuale | Finché non saranno derivabili da fase pratica. |
| Pratiche avanzate | Derivato CRM | Eventi `fase_cambiata`; senza eventi/colonne: **0 con nota «dal go-live»**, mai manuale. |
| Compromessi / riserve firmati | Derivato CRM | Evento `fase_cambiata` verso Preliminare/Rogito/Chiusa, `vendita_conclusa` o `data_vendita` in settimana; senza eventi: **0 con nota**, mai manuale. |
| Follow-up completati | Manuale | Il completamento non è registrato nel CRM. |

`agent_daily_activity` contiene solo i **7 contatori manuali**; gli altri 5 KPI non hanno colonna contatore.
`kpi_targets` contiene tutti i 12 KPI con descrizione che dichiara la fonte e colonna `ambito`
(`agente`, `immobili`, `attivita`, `telemarketing`, `agenzia`; seed `agente` e `immobili`
con i valori Excel, `attivita` da definire).

## Funnel nella UI

- Dashboard agente: potenziali assegnati in settimana (tabacchi / acq-vend), potenziali attivi,
  acquisizioni in settimana (attività / immobili), clienti in gestione, vendite concluse (snapshot),
  pipeline ferma (richiamo scaduto o azione mancante).
- Vista admin: funnel studio completo, lead telemarketing nuovi/convertiti/tasso snapshot,
  potenziali e acquisizioni per agente e tipo, clienti e vendite per agente, pipeline ferma per agente,
  confronto agenti/segmenti, drill-down.
- Vendite concluse = `data_vendita` oppure stato/fase che matcha `/vendut|chius|rogit|conclus/i`.
  È uno snapshot: la data vendita non esiste ancora nei dati odierni.
- Tempi medi lead→potenziale→acquisizione→vendita→pagamento: mostrati solo se esistono eventi con
  `metadata.da_data`; altrimenti «dal go-live». Nessun numero inventato.
- In demo i funnel usano i dati CRM reali già caricati da `useData`, in sola lettura. Se le liste sono
  vuote: zeri con nota esplicita, nessun numero simulato per il funnel.

## Clienti in gestione e potenziali

Tabella con badge tipo (Immobile/Attività), codice/numero, indirizzo/città, cliente, stato,
select `fase_pratica` (12 fasi), prossima azione, scadenza, rischio blocco, evidenziazioni:
fase mancante, azione mancante, scadenza scaduta, vendita conclusa. Salvataggio esplicito per riga.
Elenco potenziali propri (tabacchi + acq/vend) in sola lettura nel MVP, con richiamo mancante/scaduto.

Se le colonne nuove non risultano presenti, oppure in demo, le modifiche restano in `localStorage`
(`piano_organizzazione_v1:*`): nessuna scrittura sulla tabella reale.

## Dashboard iniziale (`/dashboard`) — cosa cambia per ruolo

| Ruolo | Dashboard precedente | Nuova dashboard |
|---|---|---|
| Agente | Saluto, Appuntamenti di oggi, Scadenze del giorno, Nuovi record recenti | 12 KPI propri con progress/semaforo e badge fonte, KPI più indietro rispetto alla quota del giorno, livelli propri (solo gruppi assegnati), funnel da Potenziali, «da fare oggi», appuntamenti/richiami, form giornaliero rapido, stato report e scadenza venerdì 17:00. **Nessun dato aziendale o di altri agenti.** |
| Admin | Stessi widget dell’agente su tutti i record + colonna Agente | Agenzia/Telemarketing in testa, card pagamenti «dal go-live», confronto agenti con gruppi e funnel, pipeline ferma agenzia e per agente, report da valutare (settimana corrente e precedente), obiettivi, appuntamenti agenzia compatti. |
| Super Admin | Activity Monitor in evidenza (ultimi accessi, ultimi record) + widget standard | Stessa dashboard admin; Activity Monitor spostato in sezione secondaria (accessi, totali, ultimi modificati). |
| Telemarketing | Richiami di oggi + Nuovi record recenti | Richiami di oggi, lead nuovi settimana, contatti imminenti, conversioni lead→potenziale dichiarate snapshot/proxy. Nessun KPI agente e nessun link al Piano. |

### Fonti e riuso (nessun calcolo KPI duplicato)

- `src/pages/DashboardPage.jsx` usa `usePianoOrganizzazione`, `computeDerivedKpis`,
  `funnelSnapshot`, `segmentCounts`, `percentage`, `progressTone`, `sumWeek`, `targetFor`.
- `src/components/piano/KpiGrid.jsx` (griglia 12 KPI) e `src/components/piano/DailyForm.jsx`
  (7 contatori + CRM aggiornato + note) sono componenti condivisi estratti da
  `PianoOrganizzazionePage.jsx` per non duplicare la UI e il meccanismo di salvataggio.
  La pagina Piano continua a mostrare anche il grafico; la dashboard usa `withChart={false}`.
- `praticheDaSmaltire` e `recordIdentifier` stanno in `pianoOrganizzazione.js`: scadute,
  senza prossima azione e da classificare (fase assente) sui dati CRM già in memoria.
- KPI «più indietro» = confronto tra valore e quota attesa del giorno della settimana
  (proiezione lineare dell’obiettivo settimanale); è una priorità, non un nuovo KPI.
- `usePianoOrganizzazione(weekStart, crmData, { realtime: false, enabled: isAdmin })` è usato
  solo per i report della settimana precedente lato admin: nessun doppio channel Realtime.
- In demo: contatori/report/obiettivi/gruppi da `localStorage` con prefisso
  `piano_organizzazione_v1`; funnel e KPI derivati da dati CRM reali in sola lettura;
  banner esplicito in dashboard. Nessuna scrittura remota.

### Rollback solo della dashboard

```powershell
git restore src/pages/DashboardPage.jsx
```

Solo `DashboardPage.jsx`: **non** rimuovere `src/components/piano/KpiGrid.jsx` e
`src/components/piano/DailyForm.jsx`, usati anche da `PianoOrganizzazionePage.jsx`.
`PianoOrganizzazionePage.jsx`, `pianoOrganizzazione.js` e l’hook vanno ripristinati solo se si
vuole scartare anche l’MVP KPI: in tal caso vale il rollback completo in fondo a questa nota.

## Scostamenti piano Simone vs codice reale (da dichiarare)

- `telemarketing_contacts`: esiste solo `data_ultimo_richiamo`. Non esistono primo appuntamento,
  data vendita o pagamenti (nessuna occorrenza di pagament/incass/acconto/saldo in `src`).
- `potential_tobacconists`: `data_ultimo_richiamo`, `data_presa_in_carico`, `created_at`.
- `potential_activities`: `data_richiamo` con etichette incoerenti nel codice (a volte «ultimo contatto»,
  a volte «prossimo richiamo»), `created_at`, `stato_prima_visita` + `stato_prima_visita_data`.
- `properties` / `commercial_activities`: `data_richiamo`, `scadenza_mandato`, `vetrina` solo su commercial.
  Nessuna data acquisizione/vendita.
- `appointments`: `start_time`, `end_time`, `agente_id`, `title`; nessun esito/tipo affidabile.
  `related_record_id`/`related_table` da trattare come opzionali.
- Quindi contatto→primo appuntamento→acquisizione→vendita→pagamenti **non sono calcolabili oggi**
  in modo affidabile: diventano misurabili dal go-live con le colonne/eventi preparati nello SQL.

## Cosa è derivabile subito e cosa dal go-live

- Subito (con proxy dichiarati): potenziali nuovi/assegnati, appuntamenti in agenda, acquisizioni
  via `created_at`, snapshot lead convertiti, clienti in gestione, vendite concluse via stato/fase,
  pipeline ferma, segmenti.
- Dal go-live: tempi medi, pratiche avanzate e compromessi via eventi, date acquisizione/vendita,
  primo appuntamento telemarketing, pagamenti attesi/incassati/in ritardo e tempo vendita→pagamento.

## SQL preparato (NON eseguito)

- `supabase/2026-12-21-piano-organizzazione.sql`: DDL, colonne additive, `crm_funnel_events`,
  `crm_pagamenti`, indici, RLS/policy, seed 12 KPI con `ambito`, realtime guardato.
- I trigger automatici di evento sono in una **sezione separata e commentata** richiedente
  approvazione a parte. Scelta: **non bloccare il CRM** se il logging fallisce (exception handler);
  i trigger sono `before` così valorizzano `convertito_at`, `data_acquisizione`, `data_vendita`.
- `supabase/2026-12-21-piano-organizzazione-rollback.sql`: rimuove policy, trigger, funzioni,
  tabelle, constraint e colonne aggiunte. Se `updated_at` esisteva già, va ricreato dopo il rollback.

## Decisioni Simone ancora aperte

1. Conferma/ricalibrazione degli obiettivi derivati (soprattutto lead qualificati = 15 da Excel).
2. Definizioni definitive dei KPI e valori di `stato` che contano come «vendita conclusa»
   (oggi regex `vendut|chius|rogit|conclus`).
3. Coinvolgimento di Giada/Alessia o di tutti gli agenti.
4. Obiettivi per telemarketing/segmenti/agenzia: UI e colonna `ambito` predisposte, seed solo agente.
5. Attivare o no i trigger eventi (sezione commentata).
6. Registrare o no la data vendita anche su `telemarketing_contacts` (fonte primaria resta commercial/properties + eventi).

## Approvazioni rimaste

- Esecuzione SQL e righe di prova solo dopo approvazione esplicita di Domenico.
- Commit/push su `main` = deploy su Hostinger Horizons: **non eseguiti**.
- Verifica in produzione solo dopo approvazione di Domenico/Mimmo.

## Come scartare le modifiche locali

```powershell
git status --porcelain
git restore src/App.jsx src/components/layout/Sidebar.jsx src/pages/DashboardPage.jsx
Remove-Item src/lib/pianoOrganizzazione.js, src/hooks/usePianoOrganizzazione.js, src/pages/PianoOrganizzazionePage.jsx
Remove-Item src/components/piano/KpiGrid.jsx, src/components/piano/DailyForm.jsx
Remove-Item supabase/2026-12-21-piano-organizzazione.sql, supabase/2026-12-21-piano-organizzazione-rollback.sql, PIANO-ORGANIZZAZIONE.md
```

I dati demo sono solo nel browser: rimuovere le chiavi `localStorage` che iniziano con
`piano_organizzazione_v1`.
