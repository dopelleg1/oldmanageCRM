# CRM Studio BP

Progetto OpenCode per il CRM di Studio BP: app di gestione clienti
pubblicata su manage.studiobpitalia.it. È un'applicazione distinta dal
sito web pubblico studiobpitalia.it: non confondere i due progetti.

- Cartella locale: C:\Users\super\Desktop\GIT\oldmanageCRM
- Repository: https://github.com/dopelleg1/oldmanageCRM.git
- Referenti Studio BP: Simone Cerafici (responsabile) e Cristina
  (segretaria), che usa il CRM quotidianamente.

## Richieste di Cristina (15 dicembre 2026, da resoconto telefonico)

1. Nell'assegnazione agente deve vedersi il nome del cliente.
2. Dopo una modifica la pagina deve aggiornarsi senza dover uscire e
   rientrare ogni volta.
3. Gestione potenziali acquirenti/venditori e telemarketing.

## Regole di lavoro

- Niente commit e niente push senza approvazione esplicita di Domenico.
- Nessuna modifica in produzione senza approvazione di Domenico.
- Prima di operare o rispondere al cliente, capire come il sistema vero
  funziona: diagnosi in sola lettura sul codice e, quando serve, sul
  sistema in esercizio, prima di proporre o applicare modifiche.
- Non registrare mai password, token o credenziali in file o messaggi.

## Chiarimenti operativi (Domenico, 2026-12-15)

- I clienti sono tutti di Studio BP. La visibilità dei dati tra agenti non
  è un problema di sicurezza: vedere appuntamenti/clienti di altri è solo
  una questione di comodità operativa.
- Il telemarketing non gestisce gli agenti ma i clienti, ed effettua
  l'assegnazione di un cliente a un agente quando è acquisito.

### Calendario - etichette per ruolo
- **Agente**: vede solo i propri appuntamenti (filtro esistente invariato);
  titolo evento = `tag + nome cliente` (nome/cognome quando disponibili).
- **Admin / super_admin**: comportamento invariato; titolo = `tag + nome agente`;
  vedono il calendario di tutti.
- **Telemarketing**: comportamento invariato (mostra già il cliente).
- Risoluzione nome cliente per tipo record: `properties` e
  `commercial_activities` → `nome_proprietario/cognome_proprietario`;
  `potential_activities` e `potential_tobacconists` → `nome/cognome`;
  telemarketing → `nome_azienda` o nome/cognome. Fallback sensati
  (codice, numero rivendita, città, titolo o "Cliente di <agente>"), mai
  `undefined`/stringhe vuote.
- Appuntamenti (`appointments`) in vista agente: se esiste `related_record_id`
  + `related_table`, il cliente viene risolto dal record già in memoria;
  altrimenti si mantiene il titolo libero esistente. Vista admin invariata.

### Calendario - aggiornamento senza uscire/rientrare
- `DataContext` sottoscrive Supabase Realtime (`postgres_changes` INSERT/UPDATE/DELETE)
  sulle tabelle rilevanti (properties, commercial_activities, potential_activities,
  potential_tobacconists, telemarketing_contacts, appointments, agents).
  Su evento: refetch della sola tabella toccata con debounce (~700 ms), bypassando
  la cache 3 minuti; deduplica con le richieste in-flight esistenti.
- Fallback che funziona anche senza Realtime abilitato: refetch al ritorno di
  focus/visibilità della pagina e polling leggero ogni 30 s solo a pagina visibile
  (nessuno spinner invasivo, nessun refetch se già in corso).
- Errori realtime silenziosi (`console.warn`), app funzionante anche senza
  publication Realtime abilitata lato Supabase. Cleanup completo di channel/timer
  su unmount/logout (nessuna subscription doppia). Nessuna modifica a schema DB,
  policy RLS o `.env`.
