import { format, parseISO, startOfWeek, addDays, isSameDay } from 'date-fns';
import it from 'date-fns/locale/it';

// MVP Piano Organizzazione: costanti condivise e funzioni funnel (nessuna dipendenza dal DB).
export const KPI_LIST = [
  { key: 'contatti_proattivi', label: 'Contatti proattivi', target: 125, fonte: 'Manuale', description: 'Fonte manuale: chiamate, messaggi o visite avviati da te verso nuovi contatti.' },
  { key: 'conversazioni_utili', label: 'Conversazioni utili', target: 25, fonte: 'Manuale', description: 'Fonte manuale: conversazioni con esito concreto (informazioni, appuntamento o richiamo fissato).' },
  { key: 'lead_qualificati', label: 'Lead passati a Potenziali (lead qualificati)', target: 15, fonte: 'Derivato CRM', description: 'Derivato CRM: potenziali assegnati creati nella settimana (proxy; dal go-live eventi lead_convertito_potenziale). Obiettivo Excel da ricalibrare con Simone.' },
  { key: 'appuntamenti_fissati', label: 'Appuntamenti fissati', target: 8, fonte: 'Derivato CRM', description: 'Derivato CRM: appointments con start_time nella settimana (proxy; created_at non affidabile). Dal go-live anche primi appuntamenti telemarketing.' },
  { key: 'appuntamenti_svolti', label: 'Appuntamenti svolti', target: 6, fonte: 'Manuale', description: 'Fonte manuale finché appointments non ha esito: appuntamenti effettivamente tenuti.' },
  { key: 'visite_effettuate', label: 'Visite effettuate', target: 5, fonte: 'Manuale', description: 'Fonte manuale finché appointments non ha tipo visita: visite a immobili con potenziali acquirenti.' },
  { key: 'mandati_acquisiti', label: 'Acquisizioni in conto vendita', target: 2, fonte: 'Derivato CRM', description: 'Derivato CRM: nuove righe commercial_activities + properties con agente_id nella settimana (proxy finché non esiste data_acquisizione/eventi).' },
  { key: 'annunci_pubblicati', label: 'Annunci pubblicati o aggiornati', target: 3, fonte: 'Manuale', description: 'Fonte manuale: annunci nuovi o aggiornati in modo sostanziale (foto, prezzo, descrizione).' },
  { key: 'proposte_presentate', label: 'Proposte presentate', target: 2, fonte: 'Manuale', description: 'Fonte manuale finché non saranno derivate da fase: proposte d’acquisto presentate al venditore.' },
  { key: 'pratiche_avanzate', label: 'Pratiche avanzate', target: 2, fonte: 'Derivato CRM', description: 'Derivato CRM: cambi fase_pratica nella settimana da eventi. Finché eventi/colonne non esistono: 0 con nota «dal go-live», mai manuale.' },
  { key: 'compromessi_firmati', label: 'Compromessi / riserve firmati', target: 1, fonte: 'Derivato CRM', description: 'Derivato CRM: passaggio a Preliminare/Rogito/Chiusa o data_vendita nella settimana da eventi. Finché non esistono: 0 con nota, mai manuale.' },
  { key: 'follow_up_completati', label: 'Follow-up completati', target: 25, fonte: 'Manuale', description: 'Fonte manuale: richiami e follow-up completati (entro 24 ore per i contatti qualificati).' },
];

export const KPI_KEYS = KPI_LIST.map((kpi) => kpi.key);
export const KPI_BY_KEY = Object.fromEntries(KPI_LIST.map((kpi) => [kpi.key, kpi]));
export const MANUAL_KPI_KEYS = KPI_LIST.filter((kpi) => kpi.fonte === 'Manuale').map((kpi) => kpi.key);
export const DERIVED_KPI_KEYS = KPI_LIST.filter((kpi) => kpi.fonte === 'Derivato CRM').map((kpi) => kpi.key);

export const FASI_PRATICA = [
  'Lead', 'Appuntamento', 'Valutazione', 'Mandato', 'Annuncio', 'Visite',
  'Proposta', 'Trattativa', 'Preliminare', 'Rogito', 'Chiusa', 'Persa',
];

export const LIVELLI = [
  { key: 'agenzia', label: 'Agenzia', adminOnly: true },
  { key: 'telemarketing', label: 'Telemarketing', adminOnly: true },
  { key: 'agente', label: 'Agente' },
  { key: 'immobili', label: 'Agente Immobili' },
  { key: 'attivita', label: 'Agente Attività Commerciali' },
];

export const AMBITI = LIVELLI.map((l) => l.key);

// Gruppi agente: classificazione multi-valore, NON esclusiva.
// La fonte reale sono le colonne additive su agents; in demo si usano override locali.
// Se non c'è nessuna fonte, l'agente resta "non classificato": mai dedotto da nome/email.
export const GRUPPI_AGENTE = [
  { key: 'immobili', label: 'Immobili' },
  { key: 'attivita', label: 'Attività Commerciali' },
];

export const gruppoLabel = (key) => GRUPPI_AGENTE.find((g) => g.key === key)?.label || 'Non classificato';

export const agentGroupsOf = (agent, overrides = {}) => {
  if (!agent) return [];
  const override = overrides?.[agent.id];
  if (override) {
    if (Array.isArray(override)) return GRUPPI_AGENTE.filter((g) => override.includes(g.key)).map((g) => g.key);
    if (Array.isArray(override.gruppi)) return GRUPPI_AGENTE.filter((g) => override.gruppi.includes(g.key)).map((g) => g.key);
    const flags = [
      override.gestisce_immobili ? 'immobili' : null,
      override.gestisce_attivita_commerciali ? 'attivita' : null,
    ].filter(Boolean);
    if (flags.length) return flags;
  }
  const flags = [
    agent.gestisce_immobili === true ? 'immobili' : null,
    agent.gestisce_attivita_commerciali === true ? 'attivita' : null,
  ].filter(Boolean);
  if (flags.length) return flags;

  const settori = Array.isArray(agent.settori) ? agent.settori : (Array.isArray(agent.gruppi) ? agent.gruppi : null);
  if (settori) return GRUPPI_AGENTE.filter((g) => settori.includes(g.key)).map((g) => g.key);

  const settoreSingolo = `${agent.settore || ''}`.toLowerCase();
  if (/immobil/.test(settoreSingolo)) return ['immobili'];
  if (/attivit|commercial/.test(settoreSingolo)) return ['attivita'];
  return [];
};

export const REPORT_FIELDS = [
  { key: 'collo_di_bottiglia', label: 'Principale collo di bottiglia' },
  { key: 'lead_persi_motivo', label: 'Lead persi e motivo' },
  { key: 'obiezione_frequente', label: 'Obiezione più frequente' },
  { key: 'attivita_da_correggere', label: 'Attività da correggere' },
  { key: 'supporto_necessario', label: 'Supporto necessario' },
  { key: 'obiettivo_prioritario', label: 'Obiettivo prioritario settimana successiva' },
  { key: 'kpi_target_prossima_settimana', label: 'KPI target settimana successiva' },
];

export const DEFAULT_TARGETS = Object.fromEntries(
  KPI_LIST.map((kpi) => [kpi.key, { obiettivo: kpi.target, descrizione: kpi.description }])
);

// Risoluzione obiettivi (ordine dichiarato, unica fonte per Piano e Dashboard):
// 1 byScope['<ambito>:<agentId>'] -> 2 byScope['<ambito>:default']
// -> 3 se ambito !== 'agente': byScope['agente:<agentId>'] (obiettivo personale come fallback)
// -> 4 overrides[agentId] solo per ambito 'agente' (compatibilità demo localStorage)
// -> 5 default agente -> 6 default KPI Excel.
export const targetFor = (targets, agentId, key, ambito = 'agente') => {
  const scope = `${ambito}:${agentId || 'default'}`;
  return targets?.byScope?.[scope]?.[key]
    || targets?.byScope?.[`${ambito}:default`]?.[key]
    || (ambito !== 'agente' && agentId ? targets?.byScope?.[`agente:${agentId}`]?.[key] : null)
    || (ambito === 'agente' ? targets?.overrides?.[agentId]?.[key] : null)
    || targets?.default?.[key]
    || { obiettivo: KPI_LIST.find((k) => k.key === key)?.target || 0, descrizione: '' };
};

export const STORAGE_PREFIX = 'piano_organizzazione_v1';
export const storageKey = (suffix) => `${STORAGE_PREFIX}:${suffix}`;

export const getWeekStart = (date = new Date()) => startOfWeek(date, { weekStartsOn: 1 });
export const getWeekDays = (weekStart) =>
  Array.from({ length: 7 }, (_, i) => format(addDays(weekStart, i), 'yyyy-MM-dd'));

export const formatDateIt = (date) =>
  date ? format(typeof date === 'string' ? parseISO(date) : date, 'dd/MM/yyyy') : '';

export const formatWeekLabel = (weekStart) => {
  const start = typeof weekStart === 'string' ? parseISO(weekStart) : weekStart;
  const end = addDays(start, 6);
  return `Settimana ${format(start, 'd')}–${format(end, 'd MMMM yyyy', { locale: it })}`;
};

export const isDateInWeek = (date, weekStart) => {
  const d = typeof date === 'string' ? parseISO(date) : date;
  return d && !Number.isNaN(d.getTime()) && isSameDay(startOfWeek(d, { weekStartsOn: 1 }), weekStart);
};

export const createdInWeek = (row, weekStart, fallbackFields = []) => {
  const candidates = [row?.created_at, ...fallbackFields.map((field) => row?.[field])];
  return candidates.some((value) => value && isDateInWeek(value, weekStart));
};

export const salesState = (row) => {
  if (row?.data_vendita) return true;
  const value = [row?.stato, row?.fase_pratica].filter(Boolean).join(' ');
  return /vendut|chius|rogit|conclus/i.test(value);
};

export const segmentOf = (row) => {
  if (row?.__segment) return row.__segment;
  const tipo = `${row?.tipologia || row?.categoria || row?.type || ''}`.toLowerCase();
  if (/tabacch|bar|attivit|commercial|negoz|ristor/i.test(tipo)) return 'attivita';
  if (/immobil|residenz|appartament|casa|villa/i.test(tipo)) return 'immobili';
  return 'non_classificati';
};

export const emptyDaily = (data) => ({
  data,
  ...Object.fromEntries(MANUAL_KPI_KEYS.map((key) => [key, 0])),
  crm_aggiornato: false,
  note: '',
});

export const emptyReport = (settimana) => ({
  settimana,
  ...Object.fromEntries(REPORT_FIELDS.map((field) => [field.key, ''])),
  stato: 'bozza',
  valutazione: null,
  commento_responsabile: '',
});

export const sumWeek = (dailyRows, key) =>
  (dailyRows || []).reduce((total, row) => total + (Number(row?.[key]) || 0), 0);

export const percentage = (value, target) => {
  const t = Number(target);
  if (!Number.isFinite(t) || t <= 0) return 0;
  return Math.round(((Number(value) || 0) / t) * 100);
};

export const progressTone = (percent) => {
  if (percent < 50) return { bar: 'bg-red-500', text: 'text-red-600 dark:text-red-400' };
  if (percent < 80) return { bar: 'bg-amber-500', text: 'text-amber-600 dark:text-amber-400' };
  if (percent < 100) return { bar: 'bg-blue-500', text: 'text-blue-600 dark:text-blue-400' };
  return { bar: 'bg-green-500', text: 'text-green-600 dark:text-green-400' };
};

// Derivati da useData in sola lettura: una sola fonte per KPI, mai manuale+derivato.
export const computeDerivedKpis = ({ weekStart, agentId = null, telemarketing = [], potentialActivities = [], potentialTobacconists = [], activities = [], properties = [], appointments = [], events = [] }) => {
  const matchesAgent = (row) => !agentId || row?.agente_id === agentId;
  const potentials = [...potentialActivities, ...potentialTobacconists].filter(matchesAgent);
  const clients = [...activities, ...properties].filter(matchesAgent);
  const inWeek = (value) => value && isDateInWeek(value, weekStart);

  let phaseChanges = 0;
  let compromessi = 0;
  if (events.length) {
    events.filter((e) => !agentId || e.agente_id === agentId).forEach((e) => {
      if (!inWeek(e.created_at)) return;
      if (e.evento_tipo === 'fase_cambiata') {
        phaseChanges += 1;
        if (/preliminare|rogito|chiusa/i.test(e.a_fase || '')) compromessi += 1;
      }
      if (e.evento_tipo === 'vendita_conclusa') compromessi += 1;
    });
  }
  compromessi += clients.filter((row) => inWeek(row.data_vendita)).length;

  return {
    lead_qualificati: potentials.filter((row) => createdInWeek(row, weekStart)).length,
    appuntamenti_fissati: appointments.filter((row) => matchesAgent(row) && inWeek(row.start_time)).length,
    mandati_acquisiti: clients.filter((row) => createdInWeek(row, weekStart)).length,
    pratiche_avanzate: phaseChanges,
    compromessi_firmati: compromessi,
  };
};

export const funnelSnapshot = ({ weekStart, agentId = null, telemarketing = [], potentialActivities = [], potentialTobacconists = [], activities = [], properties = [], appointments = [] }) => {
  const match = (row) => !agentId || row?.agente_id === agentId;
  const inWeek = (value) => value && isDateInWeek(value, weekStart);
  const potentials = [...potentialActivities, ...potentialTobacconists].map((r) => ({ ...r, __segment: r.__segment || segmentOf(r) })).filter(match);
  const clients = [...activities, ...properties].filter(match);
  // created_at è la fonte; data_primo_contatto/data_ultimo_richiamo sono fallback dichiarati.
  const leadInWeek = telemarketing.filter((row) => createdInWeek(row, weekStart, ['data_primo_contatto', 'data_ultimo_richiamo']));
  const leadConverted = telemarketing.filter((row) => /assegnat|convertit/i.test(row?.stato || '') || row?.convertito_at || row?.potenziale_id);
  const contattiTmk = telemarketing.filter((row) => inWeek(row.data_ultimo_richiamo)).length;

  const lastReminder = (row) => row?.data_ultimo_richiamo || row?.data_richiamo || row?.prossima_azione_data || row?.scadenza_azione;
  const stalled = [...potentials, ...clients].filter((row) => !lastReminder(row) || (lastReminder(row) && lastReminder(row) < format(weekStart, 'yyyy-MM-dd')));

  return {
    leadNuovi: leadInWeek.length,
    leadTotali: telemarketing.length,
    leadAssegnati: leadConverted.length,
    tassoConversione: telemarketing.length ? Math.round((leadConverted.length / telemarketing.length) * 100) : 0,
    contattiTmk,
    primiAppuntamentiProxy: leadConverted.length,
    potenzialiNuovi: potentials.filter((row) => createdInWeek(row, weekStart)).length,
    potenzialiTabacchi: potentialTobacconists.filter(match).filter((row) => createdInWeek(row, weekStart)).length,
    potenzialiAcqVend: potentialActivities.filter(match).filter((row) => createdInWeek(row, weekStart)).length,
    potenzialiAttivi: potentials.length,
    acquisizioni: clients.filter((row) => createdInWeek(row, weekStart)).length,
    acquisizioniAttivita: activities.filter(match).filter((row) => createdInWeek(row, weekStart)).length,
    acquisizioniImmobili: properties.filter(match).filter((row) => createdInWeek(row, weekStart)).length,
    clientiGestione: clients.length,
    venditeConcluse: clients.filter(salesState).length,
    pipelineFerma: stalled.length,
    appuntamenti: appointments.filter(match).length,
    nonClassificati: potentials.filter((row) => row.__segment === 'non_classificati').length,
  };
};

// Predisposizione tempi medi: servono eventi con metadata.da_data; senza eventi resta null.
export const averageTransitionDays = (events = [], fromType, toType) => {
  const durations = [];
  events.forEach((e) => {
    if (e.evento_tipo !== toType || !fromType) return;
    const start = e.metadata?.da_data;
    if (!start || !e.created_at) return;
    const days = Math.round((parseISO(e.created_at) - parseISO(start)) / 86400000);
    if (Number.isFinite(days) && days >= 0) durations.push(days);
  });
  if (!durations.length) return null;
  return Math.round(durations.reduce((a, b) => a + b, 0) / durations.length);
};

// Confronto segmenti senza doppio conteggio: ogni record resta in un solo segmento.
export const segmentCounts = ({ weekStart, potentialActivities = [], potentialTobacconists = [], activities = [], properties = [] }) => {
  const result = Object.fromEntries(['immobili', 'attivita', 'non_classificati'].map((key) => [
    key, { potenziali: 0, potenzialiNuovi: 0, clienti: 0, acquisizioni: 0 },
  ]));
  const addPotenziale = (row, segment) => {
    result[segment].potenziali += 1;
    if (createdInWeek(row, weekStart)) result[segment].potenzialiNuovi += 1;
  };
  const addCliente = (row, segment) => {
    result[segment].clienti += 1;
    if (createdInWeek(row, weekStart, ['data_acquisizione'])) result[segment].acquisizioni += 1;
  };
  potentialActivities.forEach((row) => addPotenziale(row, segmentOf(row)));
  potentialTobacconists.forEach((row) => addPotenziale(row, 'attivita'));
  properties.forEach((row) => addCliente(row, 'immobili'));
  activities.forEach((row) => addCliente(row, 'attivita'));
  return result;
};

// Etichetta record condivisa tra Dashboard e Piano (nessun "undefined").
export const recordIdentifier = (record) => {
  if (!record) return 'Record';
  if (record.codice) return `${record.codice}-${record.numero || ''}`.replace(/-$/, '');
  if (record.numero_rivendita) return `Riv. ${record.numero_rivendita}`;
  return record.nome_azienda
    || `${record.nome || ''} ${record.cognome || ''}`.trim()
    || record.title
    || `ID: ${String(record.id || '').slice(0, 4)}`;
};

// Da fare oggi: categorie dichiarate, calcolate in sola lettura dai dati CRM già caricati.
// Fonti: scadenza_mandato/vetrina (clienti), prossima_azione_data/scadenza_azione/data_richiamo
// (potenziali e clienti), fase_pratica (colonna nuova, se presente), __segment.
export const praticheDaSmaltire = ({ today = new Date(), agentId = null, potentialActivities = [], potentialTobacconists = [], activities = [], properties = [] }) => {
  const todayIso = typeof today === 'string' ? today : format(today, 'yyyy-MM-dd');
  const match = (row) => !agentId || row?.agente_id === agentId;
  const rows = [
    ...potentialActivities.map((row) => ({ ...row, __table: 'potential_activities', __segment: row.__segment || segmentOf(row) })),
    ...potentialTobacconists.map((row) => ({ ...row, __table: 'potential_tobacconists', __segment: 'attivita' })),
    ...activities.map((row) => ({ ...row, __table: 'commercial_activities', __segment: 'attivita' })),
    ...properties.map((row) => ({ ...row, __table: 'properties', __segment: 'immobili' })),
  ].filter(match);

  const result = { scadute: [], senzaAzione: [], daClassificare: [] };
  rows.forEach((row) => {
    const base = { id: row.id, table: row.__table, label: recordIdentifier(row), segment: row.__segment, agente_id: row.agente_id };
    const scadenze = [row.scadenza_mandato, row.vetrina, row.prossima_azione_data, row.scadenza_azione, row.data_richiamo]
      .filter(Boolean).sort();
    const prossima = row.prossima_azione_data || row.scadenza_azione || null;
    if (scadenze.length && scadenze[0] < todayIso) {
      result.scadute.push({ ...base, quando: scadenze[0] });
    } else if (!prossima && (row.data_ultimo_richiamo || row.data_richiamo)) {
      result.senzaAzione.push({ ...base, quando: row.data_ultimo_richiamo || row.data_richiamo });
    }
    if (row.__segment === 'non_classificati' || (row.__table !== 'potential_activities' && !row.fase_pratica)) {
      result.daClassificare.push(base);
    }
  });
  return result;
};

// Seed deterministico solo per i 7 contatori manuali (i derivati NON sono simulati).
const hashString = (str) => {
  let hash = 0;
  for (let i = 0; i < str.length; i += 1) {
    hash = (hash * 31 + str.charCodeAt(i)) >>> 0;
  }
  return hash;
};

export const seedDaily = (agentId, weekStart) => {
  const base = hashString(`${agentId}:${format(weekStart, 'yyyy-MM-dd')}`);
  return getWeekDays(weekStart).map((date, index) => {
    const row = emptyDaily(date);
    if (index > 4) return row;
    const wave = ((base >>> (index * 3)) % 7) + 4;
    MANUAL_KPI_KEYS.forEach((key, kpiIndex) => {
      const factor = kpiIndex < 2 ? 1 : 0.5;
      const jitter = (base + kpiIndex * 13 + index * 7) % 4;
      const target = KPI_BY_KEY[key].target;
      row[key] = Math.max(0, Math.min(target, Math.round(target * factor * (wave / 9) + jitter / 2)));
    });
    row.crm_aggiornato = index < 5 && (base + index) % 4 !== 0;
    row.note = index === 2 ? 'Dati demo manuali. Funnel: dati CRM reali, sola lettura.' : '';
    return row;
  });
};

export const seedReport = (agentId, weekStart) => ({
  ...emptyReport(format(weekStart, 'yyyy-MM-dd')),
  collo_di_bottiglia: 'Dati demo: insufficiente disponibilità per nuove valutazioni.',
  lead_persi_motivo: 'Dati demo: contatti non ricontattati entro 24 ore.',
  obiezione_frequente: 'Dati demo: tempistiche di vendita.',
  attivita_da_correggere: 'Dati demo: aumentare i follow-up.',
  supporto_necessario: 'Dati demo: supporto per la preparazione delle visite.',
  obiettivo_prioritario: 'Dati demo: acquisire nuovi mandati.',
  kpi_target_prossima_settimana: 'Dati demo: contatti proattivi e mandati.',
  stato: (hashString(agentId) % 3 === 0) ? 'inviato' : 'bozza',
});
