import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { format } from 'date-fns';
import { supabase } from '@/lib/customSupabaseClient';
import { useAuth } from '@/contexts/SupabaseAuthContext';
import {
  DEFAULT_TARGETS,
  MANUAL_KPI_KEYS,
  REPORT_FIELDS,
  STORAGE_PREFIX,
  getWeekDays,
  seedDaily,
  seedReport,
  storageKey,
} from '@/lib/pianoOrganizzazione';

const DAILY_TABLE = 'agent_daily_activity';
const REPORT_TABLE = 'agent_weekly_reports';
const TARGET_TABLE = 'kpi_targets';
const EVENTS_TABLE = 'crm_funnel_events';
const AGENT_TABLE = 'agents';
const REALTIME_TABLES = [DAILY_TABLE, REPORT_TABLE, TARGET_TABLE, EVENTS_TABLE, AGENT_TABLE];

const isAdminRole = (role) => role === 'admin' || role === 'super_admin';

const readLocal = (key, fallback) => {
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
};

const writeLocal = (key, value) => {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch (err) {
    console.warn('[piano] localStorage non disponibile:', err?.message || err);
  }
};

const normalizeDaily = (row, data) => ({
  data,
  ...Object.fromEntries(MANUAL_KPI_KEYS.map((key) => [key, Number(row?.[key]) || 0])),
  crm_aggiornato: Boolean(row?.crm_aggiornato),
  note: row?.note || '',
  id: row?.id,
});

const normalizeReport = (row, settimana) => ({
  settimana,
  ...Object.fromEntries(REPORT_FIELDS.map((field) => [field.key, row?.[field.key] || ''])),
  stato: row?.stato || 'bozza',
  valutazione: row?.valutazione ?? null,
  commento_responsabile: row?.commento_responsabile || '',
  valutato_da: row?.valutato_da || null,
  id: row?.id,
});

/**
 * Data layer del Piano Organizzazione.
 * Se le tabelle non esistono ancora resta in modalità demo localStorage e
 * NON scrive mai sul Supabase vero. I KPI derivati leggono solo i dati CRM già
 * caricati da useData (passati dalla pagina).
 */
// Opzioni per istanze secondarie (es. report della settimana precedente nella dashboard):
// `realtime: false` evita due channel Supabase con lo stesso nome; `enabled: false` evita
// letture duplicate quando l'istanza non serve al ruolo corrente.
export const usePianoOrganizzazione = (weekStart, crmData = {}, { realtime = true, enabled = true } = {}) => {
  const { user, userRole } = useAuth();
  const weekKey = weekStart ? format(weekStart, 'yyyy-MM-dd') : '';
  const weekDays = useMemo(() => (weekStart ? getWeekDays(weekStart) : []), [weekStart]);
  const [loading, setLoading] = useState(true);
  const [demoMode, setDemoMode] = useState(true);
  const [dailyByAgent, setDailyByAgent] = useState({});
  const [reportsByAgent, setReportsByAgent] = useState({});
  const [targets, setTargets] = useState({ default: DEFAULT_TARGETS, overrides: {}, byScope: {} });
  const [crmOverrides, setCrmOverrides] = useState({});
  const [crmColumnsAvailable, setCrmColumnsAvailable] = useState({});
  const [groupOverrides, setGroupOverrides] = useState({});
  const [events, setEvents] = useState([]);
  const refreshRef = useRef(null);

  // IDs demo forniti dalla pagina; mai usati per scrivere su DB.
  const demoAgentIdsRef = useRef([]);
  const admin = isAdminRole(userRole);
  const storageScope = `${STORAGE_PREFIX}:${user?.id || 'anon'}:${weekKey}`;

  const demoDailyKey = `${storageScope}:daily`;
  const demoReportsKey = `${storageScope}:reports`;
  const demoTargetsKey = `${storageKey('targets')}:scope:${user?.id || 'anon'}`;
  const crmOverridesKey = storageKey(`crm-overrides:${user?.id || 'anon'}`);
  const agentGroupsKey = storageKey(`agent-groups:${user?.id || 'anon'}`);
  const agentIdsKey = demoAgentIdsRef.current.join(',');

  const loadDemo = useCallback(() => {
    const storedDaily = readLocal(demoDailyKey, null);
    const storedReports = readLocal(demoReportsKey, null);
    const storedTargets = readLocal(demoTargetsKey, null);
    const storedOverrides = readLocal(crmOverridesKey, {});
    const storedGroups = readLocal(agentGroupsKey, {});

    setDailyByAgent(storedDaily && Object.keys(storedDaily).length ? storedDaily : Object.fromEntries(
      demoAgentIdsRef.current.map((id) => [id, seedDaily(id, weekStart)])
    ));
    setReportsByAgent(storedReports && Object.keys(storedReports).length ? storedReports : Object.fromEntries(
      demoAgentIdsRef.current.map((id) => [id, seedReport(id, weekStart)])
    ));
    setTargets(storedTargets || { default: { ...DEFAULT_TARGETS }, overrides: {}, byScope: {} });
    setCrmOverrides(storedOverrides);
    setGroupOverrides(storedGroups);
    setCrmColumnsAvailable({});
    setEvents([]);
  }, [weekStart, demoDailyKey, demoReportsKey, demoTargetsKey, crmOverridesKey, agentGroupsKey]);

  const refresh = useCallback(async () => {
    if (!user || !weekStart || !weekKey) return;
    setLoading(true);
    try {
      const dailyRes = await supabase
        .from(DAILY_TABLE)
        .select('*')
        .gte('data', weekKey)
        .lte('data', weekDays[6]);
      if (dailyRes.error) throw dailyRes.error;

      const reportRes = await supabase
        .from(REPORT_TABLE)
        .select('*')
        .eq('settimana', weekKey);
      if (reportRes.error) throw reportRes.error;

      const targetRes = await supabase.from(TARGET_TABLE).select('*');
      if (targetRes.error) throw targetRes.error;

      // Eventi: tabella opzionale, assenza = tempi medi «dal go-live».
      const eventsRes = await supabase.from(EVENTS_TABLE).select('*').gte('created_at', `${weekKey}T00:00:00Z`);
      const availableEvents = !eventsRes.error;
      if (!availableEvents) console.warn('[piano] crm_funnel_events non disponibile:', eventsRes.error?.message || eventsRes.error);

      const agentIds = Array.from(new Set([
        ...(dailyRes.data || []).map((row) => row.agente_id),
        ...(reportRes.data || []).map((row) => row.agente_id),
        ...(targetRes.data || []).map((row) => row.agente_id).filter(Boolean),
        ...demoAgentIdsRef.current,
        user.id,
      ]));

      const daily = {};
      agentIds.forEach((id) => { daily[id] = weekDays.map((date) => normalizeDaily(null, date)); });
      (dailyRes.data || []).forEach((row) => {
        if (daily[row.agente_id]) {
          const index = weekDays.indexOf(row.data);
          if (index >= 0) daily[row.agente_id][index] = normalizeDaily(row, row.data);
        }
      });

      const reports = {};
      agentIds.forEach((id) => { reports[id] = normalizeReport(null, weekKey); });
      (reportRes.data || []).forEach((row) => {
        reports[row.agente_id] = normalizeReport(row, weekKey);
      });

      const defaults = { ...DEFAULT_TARGETS };
      const overrides = {};
      const byScope = {};
      (targetRes.data || []).forEach((row) => {
        const value = { obiettivo: Number(row.obiettivo) || 0, descrizione: row.descrizione || '', id: row.id, ambito: row.ambito || 'agente' };
        const scope = `${row.ambito || 'agente'}:${row.agente_id || 'default'}`;
        byScope[scope] = { ...(byScope[scope] || {}), [row.kpi_key]: value };
        // overrides resta un fallback solo per ambito 'agente': un target per-agente
        // di immobili/attivita non deve trapelare nel livello 'agente'.
        if (row.agente_id && (row.ambito || 'agente') === 'agente') {
          overrides[row.agente_id] = { ...(overrides[row.agente_id] || {}), [row.kpi_key]: value };
        } else if (!row.agente_id && (row.ambito || 'agente') === 'agente' && defaults[row.kpi_key]) {
          defaults[row.kpi_key] = value;
        }
      });

      // Rilevamento colonne nuove su properties/commercial/potenziali: sola lettura.
      const columns = {};
      const probes = [
        ['properties', 'fase_pratica'],
        ['commercial_activities', 'fase_pratica'],
        ['potential_activities', 'prossima_azione'],
        ['potential_tobacconists', 'prossima_azione'],
      ];
      await Promise.all(probes.map(async ([table, column]) => {
        const res = await supabase.from(table).select(`id, ${column}`).limit(1);
        columns[table] = !res.error && (res.data || []).some((row) => Object.prototype.hasOwnProperty.call(row, column));
      }));

      // Gruppi agente: servono entrambe le colonne additive, altrimenti resta override locale.
      const agentsRes = await supabase
        .from(AGENT_TABLE)
        .select('id, gestisce_immobili, gestisce_attivita_commerciali')
        .limit(1);
      columns[AGENT_TABLE] = !agentsRes.error && (agentsRes.data || []).some((row) => (
        Object.prototype.hasOwnProperty.call(row, 'gestisce_immobili')
        && Object.prototype.hasOwnProperty.call(row, 'gestisce_attivita_commerciali')
      ));

      setDailyByAgent(daily);
      setReportsByAgent(reports);
      setTargets({ default: defaults, overrides, byScope });
      setCrmColumnsAvailable(columns);
      setCrmOverrides(readLocal(crmOverridesKey, {}));
      setGroupOverrides(columns[AGENT_TABLE] ? {} : readLocal(agentGroupsKey, {}));
      setEvents(availableEvents ? (eventsRes.data || []) : []);
      setDemoMode(false);
    } catch (err) {
      // Tabelle non create o RLS non configurata: resta in demo, nessuna scrittura remota.
      console.warn('[piano] lettura tabelle non disponibile, modalità demo attiva:', err?.message || err);
      setDemoMode(true);
      loadDemo();
    } finally {
      setLoading(false);
    }
  }, [user, weekStart, weekKey, weekDays, crmOverridesKey, agentGroupsKey, loadDemo]);

  refreshRef.current = refresh;

  const setDemoAgentIds = useCallback((ids) => {
    const next = Array.isArray(ids) ? ids : [];
    const changed = next.length !== demoAgentIdsRef.current.length || next.some((id, i) => id !== demoAgentIdsRef.current[i]);
    if (changed) demoAgentIdsRef.current = next;
  }, []);

  useEffect(() => {
    if (!enabled) {
      setLoading(false);
      setDemoMode(true);
      return;
    }
    refresh();
  }, [weekKey, enabled]); // eslint-disable-line react-hooks/exhaustive-deps -- refresh via closure; weekKey guida il cambio settimana

  useEffect(() => {
    if (demoMode) loadDemo();
  }, [agentIdsKey, demoMode, loadDemo]);

  useEffect(() => {
    if (!realtime || demoMode || !user) return undefined;
    let channel;
    try {
      channel = supabase
        .channel(`piano-organizzazione-${user.id}`)
        .on('postgres_changes', { event: '*', schema: 'public' }, (payload) => {
          if (REALTIME_TABLES.includes(payload?.table)) refreshRef.current?.();
        })
        .subscribe((status) => {
          if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
            console.warn('[piano] realtime non attivo:', status);
          }
        });
    } catch (err) {
      console.warn('[piano] realtime non disponibile:', err?.message || err);
      channel = null;
    }
    return () => {
      if (channel) {
        try { supabase.removeChannel(channel); } catch (err) { console.warn('[piano] cleanup realtime:', err?.message || err); }
      }
    };
  }, [realtime, demoMode, user]);

  const saveDaily = useCallback(async (agentId, row) => {
    if (!row?.data) return { error: new Error('Giornata non valida') };
    const normalized = normalizeDaily(row, row.data);
    if (demoMode) {
      setDailyByAgent((prev) => {
        const current = prev[agentId] || weekDays.map((date) => normalizeDaily(null, date));
        const next = current.map((item) => (item.data === row.data ? { ...normalized, id: item.id } : item));
        const value = { ...prev, [agentId]: next };
        writeLocal(demoDailyKey, value);
        return value;
      });
      return { data: normalized };
    }

    const payload = {
      agente_id: agentId,
      data: normalized.data,
      ...Object.fromEntries(MANUAL_KPI_KEYS.map((key) => [key, normalized[key]])),
      crm_aggiornato: normalized.crm_aggiornato,
      note: normalized.note,
    };
    const { data, error } = await supabase
      .from(DAILY_TABLE)
      .upsert(payload, { onConflict: 'agente_id,data' })
      .select()
      .single();
    if (!error) {
      setDailyByAgent((prev) => ({
        ...prev,
        [agentId]: (prev[agentId] || []).map((item) => (item.data === row.data ? normalizeDaily(data, row.data) : item)),
      }));
    }
    return { data, error };
  }, [demoMode, weekDays, demoDailyKey]);

  const saveReport = useCallback(async (agentId, report, stato) => {
    const normalized = { ...normalizeReport(report, weekKey), ...(stato ? { stato } : {}) };
    if (demoMode) {
      setReportsByAgent((prev) => {
        const value = { ...prev, [agentId]: normalized };
        writeLocal(demoReportsKey, value);
        return value;
      });
      return { data: normalized };
    }

    const payload = {
      agente_id: agentId,
      settimana: weekKey,
      ...Object.fromEntries(REPORT_FIELDS.map((field) => [field.key, normalized[field.key]])),
      stato: normalized.stato,
    };
    const { data, error } = await supabase
      .from(REPORT_TABLE)
      .upsert(payload, { onConflict: 'agente_id,settimana' })
      .select()
      .single();
    if (!error) setReportsByAgent((prev) => ({ ...prev, [agentId]: normalizeReport(data, weekKey) }));
    return { data, error };
  }, [demoMode, weekKey, demoReportsKey]);

  const saveValutazione = useCallback(async (agentId, valutazione, commento) => {
    if (!admin) return { error: new Error('Solo admin/super_admin possono valutare') };
    if (demoMode) {
      setReportsByAgent((prev) => {
        const current = prev[agentId] || normalizeReport(null, weekKey);
        const value = {
          ...prev,
          [agentId]: {
            ...current,
            valutazione: Number(valutazione) || null,
            commento_responsabile: commento || '',
            stato: current.stato === 'bozza' ? 'valutato' : current.stato,
          },
        };
        writeLocal(demoReportsKey, value);
        return value;
      });
      return { data: true };
    }

    const { data, error } = await supabase
      .from(REPORT_TABLE)
      .update({
        valutazione: Number(valutazione) || null,
        commento_responsabile: commento || '',
        valutato_da: user.id,
        valutato_at: new Date().toISOString(),
        stato: 'valutato',
      })
      .eq('agente_id', agentId)
      .eq('settimana', weekKey)
      .select()
      .single();
    if (!error) setReportsByAgent((prev) => ({ ...prev, [agentId]: normalizeReport(data, weekKey) }));
    return { data, error };
  }, [admin, demoMode, user, weekKey, demoReportsKey]);

  const saveTargets = useCallback(async (targetValues, agentId = null, ambito = 'agente') => {
    if (!admin) return { error: new Error('Solo admin/super_admin possono modificare gli obiettivi') };
    if (demoMode) {
      setTargets((prev) => {
        const scope = `${ambito}:${agentId || 'default'}`;
        const values = Object.fromEntries(Object.entries(targetValues).map(([key, v]) => [key, { ...v, ambito }]));
        const value = agentId
          ? { ...prev, overrides: { ...prev.overrides, [agentId]: { ...(prev.overrides[agentId] || {}), ...values } }, byScope: { ...prev.byScope, [scope]: { ...(prev.byScope[scope] || {}), ...values } } }
          : { ...prev, default: { ...prev.default, ...values }, byScope: { ...prev.byScope, [scope]: { ...(prev.byScope[scope] || {}), ...values } } };
        writeLocal(demoTargetsKey, value);
        return value;
      });
      return { data: true };
    }

    const rows = Object.entries(targetValues).filter(([, v]) => v).map(([kpi_key, v]) => ({
      agente_id: agentId || null,
      ambito,
      kpi_key,
      obiettivo: Number(v.obiettivo) || 0,
      descrizione: v.descrizione || '',
      updated_by: user.id,
    }));
    if (!rows.length) return { data: [] };
    let error = null;
    for (const row of rows) {
      let query = supabase.from(TARGET_TABLE).update({
        obiettivo: row.obiettivo,
        descrizione: row.descrizione,
        updated_by: row.updated_by,
      }).eq('kpi_key', row.kpi_key).eq('ambito', ambito);
      query = agentId ? query.eq('agente_id', agentId) : query.is('agente_id', null);
      const updated = await query.select().maybeSingle();
      if (updated.error) { error = updated.error; break; }
      if (!updated.data) {
        const inserted = await supabase.from(TARGET_TABLE).insert(row).select().maybeSingle();
        if (inserted.error) { error = inserted.error; break; }
      }
    }
    if (!error) await refresh();
    return { error };
  }, [admin, demoMode, user, demoTargetsKey, refresh]);

  const saveCrmTracking = useCallback(async (table, entityId, fields) => {
    const localOnly = demoMode || !crmColumnsAvailable[table];
    if (localOnly) {
      setCrmOverrides((prev) => {
        const key = `${table}:${entityId}`;
        const value = { ...prev, [key]: { ...(prev[key] || {}), ...fields } };
        writeLocal(crmOverridesKey, value);
        return value;
      });
      return { data: fields, local: true };
    }
    const { data, error } = await supabase
      .from(table)
      .update({ ...fields, updated_at: new Date().toISOString() })
      .eq('id', entityId)
      .select()
      .single();
    if (!error && data) {
      const key = `${table}:${entityId}`;
      setCrmOverrides((prev) => ({ ...prev, [key]: { fields, confirmed: true } }));
    }
    return { data, error, local: false };
  }, [demoMode, crmColumnsAvailable, crmOverridesKey]);

  const saveAgentGroups = useCallback(async (agentId, groups) => {
    if (!admin) return { error: new Error('Solo admin/super_admin possono assegnare i gruppi') };
    const selected = Array.isArray(groups) ? groups : [];
    const fields = {
      gestisce_immobili: selected.includes('immobili'),
      gestisce_attivita_commerciali: selected.includes('attivita'),
    };
    if (demoMode || !crmColumnsAvailable[AGENT_TABLE]) {
      setGroupOverrides((prev) => {
        const value = { ...prev, [agentId]: { ...fields, gruppi: selected } };
        writeLocal(agentGroupsKey, value);
        return value;
      });
      return { data: fields, local: true };
    }
    const { data, error } = await supabase
      .from(AGENT_TABLE)
      .update(fields)
      .eq('id', agentId)
      .select()
      .single();
    return { data, error, local: false };
  }, [admin, demoMode, crmColumnsAvailable, agentGroupsKey]);

  return {
    loading,
    demoMode,
    dailyByAgent,
    reportsByAgent,
    targets,
    events,
    crmOverrides,
    crmColumnsAvailable,
    groupOverrides,
    crmData,
    setDemoAgentIds,
    saveDaily,
    saveReport,
    saveValutazione,
    saveTargets,
    saveCrmTracking,
    saveAgentGroups,
    refresh,
  };
};
