import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Helmet } from 'react-helmet-async';
import { motion } from 'framer-motion';
import { Link } from 'react-router-dom';
import { addDays, format, isAfter, isToday, parseISO } from 'date-fns';
import { it } from 'date-fns/locale';
import { useAuth } from '@/contexts/SupabaseAuthContext';
import { useData } from '@/contexts/DataContext';
import { usePianoOrganizzazione } from '@/hooks/usePianoOrganizzazione';
import { supabase } from '@/lib/customSupabaseClient';
import {
  Alert, AlertDescription, AlertTitle,
} from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import DailyForm from '@/components/piano/DailyForm';
import KpiGrid from '@/components/piano/KpiGrid';
import { RingLoader } from 'react-spinners';
import {
  Activity, AlertTriangle, ArrowRight, CalendarCheck, CheckCircle2, Clock, Home,
  Info, Key, Phone, ShieldAlert, Target, TrendingDown, Users,
} from 'lucide-react';
import {
  KPI_LIST,
  MANUAL_KPI_KEYS,
  agentGroupsOf,
  computeDerivedKpis,
  formatDateIt,
  formatWeekLabel,
  funnelSnapshot,
  getWeekDays,
  getWeekStart,
  gruppoLabel,
  percentage,
  praticheDaSmaltire,
  progressTone,
  recordIdentifier,
  segmentCounts,
  segmentOf,
  sumWeek,
  targetFor,
} from '@/lib/pianoOrganizzazione';

const ROLE_LABELS = {
  super_admin: 'Super Admin',
  admin: 'Admin',
  agente: 'Agente',
  telemarketing: 'Telemarketing',
};

const DemoBanner = ({ groupsSource }) => (
  <Alert className="bg-amber-50 border-amber-200 dark:bg-amber-950/30">
    <Info className="h-4 w-4" />
    <div>
      <AlertTitle>Modalità demo locale attiva</AlertTitle>
      <AlertDescription>
        Le tabelle del Piano non sono ancora state create: contatori manuali, report e obiettivi sono
        simulati e salvati solo in questo browser. Nessuna scrittura va sul database vero.
        I KPI derivati e il funnel leggono i dati CRM reali in sola lettura.
        {` Gruppi agente: ${groupsSource}.`}
        {' '}Obiettivi «Attività Commerciali»: da definire con Simone (nessun valore inventato).
      </AlertDescription>
    </div>
  </Alert>
);

const StatCard = ({ label, value, note, tone = 'text-foreground' }) => (
  <Card className="shadow-sm">
    <CardHeader className="pb-2 pt-4">
      <CardDescription className="text-xs">{label}</CardDescription>
    </CardHeader>
    <CardContent className="pb-4">
      <div className={`text-2xl font-bold ${tone}`}>{value}</div>
      {note && <p className="mt-1 text-[11px] text-muted-foreground">{note}</p>}
    </CardContent>
  </Card>
);

const FunnelStrip = ({ snapshot, label }) => (
  <Card className="border-t-4 border-t-blue-500">
    <CardHeader className="pb-2">
      <CardTitle className="text-base">{label}</CardTitle>
      <CardDescription className="text-xs">
        Snapshot dai dati CRM esistenti: lead = telemarketing senza agente assegnato.
        Tempi funnel e pagamenti: dal go-live.
      </CardDescription>
    </CardHeader>
    <CardContent className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3">
      <StatCard label="Lead nuovi (sett.)" value={snapshot.leadNuovi} />
      <StatCard label="Lead → potenziale" value={`${snapshot.leadAssegnati} (${snapshot.tassoConversione}%)`} note="proxy: stato/convertito_at" />
      <StatCard label="Potenziali nuovi" value={snapshot.potenzialiNuovi} />
      <StatCard label="Acquisizioni (sett.)" value={snapshot.acquisizioni} note="proxy: created_at" />
      <StatCard label="Clienti in gestione" value={snapshot.clientiGestione} />
      <StatCard label="Vendite concluse" value={snapshot.venditeConcluse} note="snapshot: fase/stato" />
    </CardContent>
  </Card>
);

const AgentFunnel = ({ snapshot }) => (
  <Card className="border-t-4 border-t-green-500">
    <CardHeader className="pb-2">
      <CardTitle className="text-base">Funnel personale (da Potenziali in poi)</CardTitle>
      <CardDescription className="text-xs">Solo i tuoi record. Lead e telemarketing restano a livello studio.</CardDescription>
    </CardHeader>
    <CardContent className="grid grid-cols-2 md:grid-cols-4 gap-3">
      <StatCard label="Potenziali seguiti" value={snapshot.potenzialiAttivi} />
      <StatCard label="Acquisizioni (sett.)" value={snapshot.acquisizioni} note="proxy: created_at" />
      <StatCard label="Clienti in gestione" value={snapshot.clientiGestione} />
      <StatCard label="Vendite concluse" value={snapshot.venditeConcluse} note="snapshot: fase/stato" />
    </CardContent>
  </Card>
);

const LaggingPanel = ({ rows, dayLabel }) => (
  <Card className="border-t-4 border-t-red-500">
    <CardHeader className="pb-2">
      <CardTitle className="text-base flex items-center gap-2"><TrendingDown className="h-4 w-4 text-red-500" /> KPI più indietro</CardTitle>
      <CardDescription className="text-xs">
        Confronto con la quota attesa di {dayLabel} (proiezione lineare dell’obiettivo settimanale, non un numero inventato).
      </CardDescription>
    </CardHeader>
    <CardContent className="space-y-2">
      {rows.length ? rows.map((row) => {
        const tone = progressTone(row.percent);
        return (
          <div key={row.key} className="flex items-center justify-between gap-3 text-sm border-b border-dashed pb-2 last:border-0 last:pb-0">
            <span className="font-medium">{row.label}</span>
            <div className="flex items-center gap-2">
              <span className="text-xs text-muted-foreground">{row.value}/{row.obiettivo} · atteso ~{row.expected}</span>
              <Badge variant="destructive">{row.gap} under</Badge>
              <span className={`text-xs font-semibold ${tone.text}`}>{row.percent}%</span>
            </div>
          </div>
        );
      }) : <p className="text-sm text-muted-foreground">Nessun KPI sotto la quota attesa di oggi.</p>}
    </CardContent>
  </Card>
);

const TodoPanel = ({ todo, agentMap, showAgent, title }) => {
  const groups = [
    { key: 'scadute', label: 'Scadute', icon: AlertTriangle, rows: todo.scadute },
    { key: 'senzaAzione', label: 'Senza prossima azione', icon: Clock, rows: todo.senzaAzione },
    { key: 'daClassificare', label: 'Da classificare (fase assente)', icon: Info, rows: todo.daClassificare },
  ];
  return (
    <Card>
      <CardHeader className="pb-2">
        <CardTitle className="text-base flex items-center gap-2"><AlertTriangle className="h-4 w-4 text-red-500" /> {title}</CardTitle>
        <CardDescription className="text-xs">
          Fonti: scadenza_mandato, vetrina, prossima_azione_data, scadenza_azione, data_richiamo, fase_pratica (quando presente).
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          {groups.map((group) => (
            <div key={group.key} className="rounded-md border p-3">
              <div className="flex items-center gap-2 text-xs text-muted-foreground">
                <group.icon className="h-4 w-4" /> {group.label}
              </div>
              <div className="text-2xl font-bold">{group.rows.length}</div>
            </div>
          ))}
        </div>
        {groups.some((group) => group.rows.length > 0) && (
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Pratiche / contatti</TableHead>
                  {showAgent && <TableHead>Agente</TableHead>}
                  <TableHead>Segmento</TableHead>
                  <TableHead>Data</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {groups.flatMap((group) => group.rows.slice(0, 3).map((row) => (
                  <TableRow key={`${group.key}-${row.id}`}>
                    <TableCell className="font-medium max-w-[220px] truncate" title={row.label}>{row.label}</TableCell>
                    {showAgent && <TableCell>{agentMap[row.agente_id] || 'N/A'}</TableCell>}
                    <TableCell>
                      <Badge variant="outline">{row.segment === 'immobili' ? 'Immobili' : row.segment === 'attivita' ? 'Attività' : 'Non classificati'}</Badge>
                    </TableCell>
                    <TableCell className="text-xs">{row.quando ? formatDateIt(row.quando) : '—'}</TableCell>
                  </TableRow>
                )))}
              </TableBody>
            </Table>
          </div>
        )}
      </CardContent>
    </Card>
  );
};

const SegmentPanel = ({ rows, nonClassificati, groups }) => (
  <Card>
    <CardHeader className="pb-2">
      <CardTitle className="text-base">Livelli propri</CardTitle>
      <CardDescription className="text-xs">
        Segmenti assegnati all’agente, non esclusivi: ogni record resta in un solo segmento.
        {!groups.length ? ' Nessun gruppo assegnato: nessun segmento viene dedotto dal nome.' : ''}
      </CardDescription>
    </CardHeader>
    <CardContent className="space-y-2">
      <div className="overflow-x-auto">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Livello</TableHead>
              <TableHead>Potenziali</TableHead>
              <TableHead>Nuovi potenziali</TableHead>
              <TableHead>Clienti</TableHead>
              <TableHead>Acquisizioni</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((row) => (
              <TableRow key={row.key}>
                <TableCell className="font-medium">{row.label}</TableCell>
                <TableCell>{row.data.potenziali}</TableCell>
                <TableCell>{row.data.potenzialiNuovi}</TableCell>
                <TableCell>{row.data.clienti}</TableCell>
                <TableCell>{row.data.acquisizioni}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
      {nonClassificati > 0 && (
        <p className="text-xs text-amber-600 dark:text-amber-400">
          Record non classificati: {nonClassificati} (conteggiati nel totale agente, esclusi dai segmenti).
        </p>
      )}
    </CardContent>
  </Card>
);

const AppointmentsPanel = ({ rows, agentMap, showAgent, title = 'Appuntamenti di Oggi' }) => (
  <Card className="border-t-4 border-t-blue-500">
    <CardHeader className="pb-2">
      <CardTitle className="text-base flex items-center gap-2"><CalendarCheck className="h-4 w-4 text-blue-500" /> {title}</CardTitle>
      {showAgent && <Badge variant="secondary">{rows.length}</Badge>}
    </CardHeader>
    <CardContent>
      {rows.length ? (
        <div className="overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Ora</TableHead>
                {showAgent && <TableHead>Agente</TableHead>}
                <TableHead>Dettagli</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.slice(0, 8).map((app) => (
                <TableRow key={app.id}>
                  <TableCell className="font-medium">{format(parseISO(app.start_time), 'HH:mm')}</TableCell>
                  {showAgent && <TableCell>{agentMap[app.agente_id] || 'N/A'}</TableCell>}
                  <TableCell>{app.title || recordIdentifier(app)}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      ) : <p className="text-sm text-muted-foreground text-center py-6">Nessun appuntamento per oggi.</p>}
    </CardContent>
  </Card>
);

const RemindersPanel = ({ rows }) => (
  <Card>
    <CardHeader className="pb-2">
      <CardTitle className="text-base flex items-center gap-2"><Clock className="h-4 w-4 text-orange-500" /> Richiami imminenti (tuoi)</CardTitle>
      <CardDescription className="text-xs">Campi disponibili: data_richiamo, prossima_azione_data, scadenza_azione (entro 7 giorni).</CardDescription>
    </CardHeader>
    <CardContent className="space-y-2">
      {rows.length ? rows.slice(0, 5).map((row) => (
        <div key={row.id} className="flex justify-between items-center text-sm border-b border-dashed pb-1 last:border-0">
          <span className="truncate max-w-[220px] font-medium" title={row.label}>{row.label}</span>
          <span className="text-xs text-muted-foreground">{formatDateIt(row.quando)}</span>
        </div>
      )) : <p className="text-sm text-muted-foreground">Nessun richiamo imminente registrato.</p>}
    </CardContent>
  </Card>
);

const ReportPanel = ({ report, fridayLabel, overdue, link }) => {
  const stato = report?.stato || 'bozza';
  return (
    <Card>
      <CardHeader className="pb-2">
        <CardTitle className="text-base flex items-center gap-2"><CheckCircle2 className="h-4 w-4 text-green-600" /> Report settimanale</CardTitle>
        <CardDescription className="text-xs">Scadenza: {fridayLabel} · valutazione Simone 1–5.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-2 text-sm">
        <div className="flex items-center gap-2">
          <span>Stato:</span>
          {stato === 'valutato' ? <Badge variant="default">Valutato</Badge> : stato === 'inviato' ? <Badge variant="success">Inviato</Badge> : <Badge variant="secondary">Bozza</Badge>}
          {overdue && <Badge variant="destructive">Oltre scadenza</Badge>}
        </div>
        {report?.valutazione != null && <p>Valutazione: <strong>{report.valutazione}/5</strong></p>}
        {report?.commento_responsabile && <p className="text-xs text-muted-foreground">Commento Simone: {report.commento_responsabile}</p>}
        {link && (
          <Button variant="outline" size="sm" asChild className="mt-2">
            <Link to={link}>Apri il form completo <ArrowRight className="ml-2 h-4 w-4" /></Link>
          </Button>
        )}
      </CardContent>
    </Card>
  );
};

const DashboardPage = () => {
  const { user, userRole } = useAuth();
  const {
    agents, appointments, properties, activities, potentialTobacconists,
    potentialActivities, telemarketing, loading: dataLoading,
  } = useData();

  const isAdmin = userRole === 'admin' || userRole === 'super_admin';
  const isAgent = userRole === 'agente';
  const isTelemarketing = userRole === 'telemarketing';

  const weekStart = useMemo(() => getWeekStart(new Date()), []);
  const prevWeekStart = useMemo(() => getWeekStart(addDays(new Date(), -7)), []);
  const crmData = useMemo(() => ({
    agents, appointments, properties, activities, potentialTobacconists, potentialActivities, telemarketing,
  }), [agents, appointments, properties, activities, potentialTobacconists, potentialActivities, telemarketing]);

  const piano = usePianoOrganizzazione(weekStart, crmData);
  // Seconda istanza, senza realtime, solo per i report della settimana precedente (admin).
  const prevPiano = usePianoOrganizzazione(isAdmin ? prevWeekStart : null, crmData, {
    realtime: false, enabled: isAdmin,
  });
  const {
    loading, demoMode, dailyByAgent, reportsByAgent, targets, events,
    groupOverrides, setDemoAgentIds, saveDaily,
  } = piano;

  const [recentLogins, setRecentLogins] = useState([]);

  const agentMap = useMemo(() => agents.reduce((acc, agent) => {
    acc[agent.id] = agent.name || agent.email || 'Agente';
    return acc;
  }, {}), [agents]);
  const agenti = useMemo(() => agents.filter((agent) => agent?.role === 'agente'), [agents]);

  useEffect(() => {
    setDemoAgentIds(isAdmin ? agenti.map((agent) => agent.id) : isAgent ? [user?.id].filter(Boolean) : []);
  }, [agenti, isAdmin, isAgent, user?.id, setDemoAgentIds]);

  useEffect(() => {
    if (userRole !== 'super_admin' || !agents.length) return;
    let cancelled = false;
    const fetchLogins = async () => {
      try {
        const { data, error } = await supabase.rpc('get_users_last_sign_in', {
          p_user_ids: agents.map((agent) => agent.id),
        });
        if (error || cancelled || !data) return;
        const merged = data
          .map((login) => {
            const agent = agents.find((item) => item.id === login.id);
            return { ...login, name: agent?.name || 'Unknown', email: agent?.email || 'Unknown' };
          })
          .filter((login) => login.last_sign_in_at)
          .sort((a, b) => new Date(b.last_sign_in_at) - new Date(a.last_sign_in_at))
          .slice(0, 3);
        if (!cancelled) setRecentLogins(merged);
      } catch (err) {
        console.warn('[dashboard] ultimi accessi non disponibili:', err?.message || err);
      }
    };
    fetchLogins();
    return () => { cancelled = true; };
  }, [userRole, agents]);

  const groupsFor = useCallback((agent) => agentGroupsOf(agent, groupOverrides), [groupOverrides]);
  const currentAgent = useMemo(() => agents.find((agent) => agent.id === user?.id), [agents, user]);
  const myGroups = useMemo(() => (isAgent ? groupsFor(currentAgent) : []), [isAgent, currentAgent, groupsFor]);
  const groupsSource = demoMode
    ? 'override locale dichiarato in questo browser (NON dedotti da nome/email)'
    : 'colonne gestisce_immobili / gestisce_attivita_commerciali su agents, quando presenti';

  const derivedFor = useCallback((agentId = null) => computeDerivedKpis({
    ...crmData, weekStart, agentId, events,
  }), [crmData, weekStart, events]);
  const snapshotFor = useCallback((agentId = null) => funnelSnapshot({
    ...crmData, weekStart, agentId,
  }), [crmData, weekStart]);

  const crmForGroups = useCallback((agentId) => {
    const potentials = [
      ...potentialActivities.map((row) => ({ ...row, __segment: segmentOf(row) })),
      ...potentialTobacconists.map((row) => ({ ...row, __segment: 'attivita' })),
    ].filter((row) => row.agente_id === agentId);
    const clients = [
      ...properties.map((row) => ({ ...row, __segment: 'immobili' })),
      ...activities.map((row) => ({ ...row, __segment: 'attivita' })),
    ].filter((row) => row.agente_id === agentId);
    return { potentials, clients };
  }, [potentialActivities, potentialTobacconists, properties, activities]);

  const segmentsFor = useCallback((agentId, groups) => {
    const { potentials, clients } = crmForGroups(agentId);
    // I potenziali hanno già __segment: vanno tutti in potentialActivities per evitare doppi conteggi.
    const counts = segmentCounts({
      weekStart,
      potentialActivities: potentials,
      potentialTobacconists: [],
      activities: clients.filter((row) => row.__segment === 'attivita'),
      properties: clients.filter((row) => row.__segment === 'immobili'),
    });
    const rows = [{
      key: 'agente',
      label: 'Agente (totale — solo propri KPI)',
      data: {
        potenziali: potentials.length,
        potenzialiNuovi: counts.immobili.potenzialiNuovi + counts.attivita.potenzialiNuovi + counts.non_classificati.potenzialiNuovi,
        clienti: clients.length,
        acquisizioni: counts.immobili.acquisizioni + counts.attivita.acquisizioni + counts.non_classificati.acquisizioni,
      },
    }];
    groups.forEach((key) => {
      rows.push({ key, label: `Agente ${gruppoLabel(key)}`, data: counts[key] });
    });
    return { rows, nonClassificati: counts.non_classificati.potenziali };
  }, [crmForGroups, weekStart]);

  const globalSnapshot = useMemo(() => snapshotFor(null), [snapshotFor]);
  const mySnapshot = useMemo(() => (isAgent ? snapshotFor(user?.id) : null), [isAgent, snapshotFor, user?.id]);
  const mySegments = useMemo(() => (isAgent ? segmentsFor(user?.id, myGroups) : null), [isAgent, segmentsFor, user?.id, myGroups]);
  const myDerived = useMemo(() => (isAgent ? derivedFor(user?.id) : null), [isAgent, derivedFor, user?.id]);
  const myDaily = useMemo(() => (isAgent ? dailyByAgent[user?.id] || [] : []), [isAgent, dailyByAgent, user?.id]);
  const myReport = useMemo(() => (isAgent ? reportsByAgent[user?.id] : null), [isAgent, reportsByAgent, user?.id]);

  const todo = useMemo(() => praticheDaSmaltire({
    today: new Date(), agentId: isAgent ? user?.id : null, ...crmData,
  }), [isAgent, user?.id, crmData]);

  const todaysAppointments = useMemo(() => appointments
    .filter((app) => isAdmin || app.agente_id === user?.id)
    .filter((app) => app.start_time && isToday(parseISO(app.start_time)))
    .sort((a, b) => new Date(a.start_time) - new Date(b.start_time)), [appointments, isAdmin, user?.id]);

  const myReminders = useMemo(() => {
    if (!isAgent) return [];
    const todayIso = format(new Date(), 'yyyy-MM-dd');
    const limitIso = format(addDays(new Date(), 7), 'yyyy-MM-dd');
    const rows = [
      ...potentialActivities, ...potentialTobacconists, ...activities, ...properties,
    ].filter((row) => row.agente_id === user?.id);
    return rows.map((row) => {
      const quando = row.prossima_azione_data || row.scadenza_azione || row.data_richiamo;
      return quando ? { id: row.id, label: recordIdentifier(row), quando } : null;
    }).filter((row) => row && row.quando >= todayIso && row.quando <= limitIso)
      .sort((a, b) => a.quando.localeCompare(b.quando));
  }, [isAgent, potentialActivities, potentialTobacconists, activities, properties, user?.id]);

  const friday = addDays(weekStart, 4);
  const fridayIso = format(friday, 'yyyy-MM-dd');
  const fridayLabel = `${format(friday, 'EEEE d MMMM', { locale: it })} alle 17:00`;
  const reportOverdue = isAfter(new Date(), new Date(`${fridayIso}T17:00:00`)) && (myReport?.stato || 'bozza') === 'bozza';

  const lagging = useMemo(() => {
    if (!isAgent) return [];
    const dayIndex = (new Date().getDay() + 6) % 7;
    const quota = (dayIndex + 1) / 7;
    return KPI_LIST.map((kpi) => {
      const value = kpi.fonte === 'Manuale' ? sumWeek(myDaily, kpi.key) : (myDerived?.[kpi.key] || 0);
      const obiettivo = targetFor(targets, user?.id, kpi.key, 'agente').obiettivo;
      const expected = Math.round(obiettivo * quota);
      const percent = percentage(value, obiettivo);
      return { key: kpi.key, label: kpi.label, value, obiettivo, expected, gap: Math.max(0, expected - value), percent };
    }).filter((row) => row.gap > 0 && row.percent < 100)
      .sort((a, b) => b.gap - a.gap).slice(0, 3);
  }, [isAgent, myDaily, myDerived, targets, user?.id]);

  const comparison = useMemo(() => agenti.map((agent) => {
    const rows = dailyByAgent[agent.id] || [];
    const derived = derivedFor(agent.id);
    const percents = KPI_LIST.map((kpi) => percentage(
      kpi.fonte === 'Manuale' ? sumWeek(rows, kpi.key) : (derived[kpi.key] || 0),
      targetFor(targets, agent.id, kpi.key, 'agente').obiettivo,
    ));
    const raggiunti = percents.filter((value) => value >= 100).length;
    return {
      agent,
      groups: groupsFor(agent),
      media: Math.round(percents.reduce((sum, value) => sum + Math.min(value, 100), 0) / KPI_LIST.length),
      raggiunti,
      snapshot: snapshotFor(agent.id),
    };
  }), [agenti, dailyByAgent, derivedFor, targets, groupsFor, snapshotFor]);

  const pendingReports = useMemo(() => agenti.map((agent) => {
    const current = reportsByAgent[agent.id];
    const previous = prevPiano.reportsByAgent[agent.id];
    return [
      current?.stato === 'inviato' && current?.valutazione == null ? { agent, settimana: formatWeekLabel(weekStart) } : null,
      previous?.stato === 'inviato' && previous?.valutazione == null ? { agent, settimana: formatWeekLabel(prevWeekStart) } : null,
    ].filter(Boolean);
  }).flat(), [agenti, reportsByAgent, prevPiano.reportsByAgent, weekStart, prevWeekStart]);

  const pipelineByAgent = useMemo(() => agenti.map((agent) => ({
    agent,
    todo: praticheDaSmaltire({ today: new Date(), agentId: agent.id, ...crmData }),
  })), [agenti, crmData]);

  const telemarketingToday = useMemo(() => telemarketing
    .filter((row) => row.data_ultimo_richiamo && isToday(parseISO(row.data_ultimo_richiamo)))
    .filter((row) => row.agente_id === user?.id || !row.agente_id), [telemarketing, user?.id]);

  const telemarketingSoon = useMemo(() => {
    const todayIso = format(new Date(), 'yyyy-MM-dd');
    const limitIso = format(addDays(new Date(), 7), 'yyyy-MM-dd');
    return telemarketing
      .filter((row) => row.data_ultimo_richiamo
        && row.data_ultimo_richiamo >= todayIso && row.data_ultimo_richiamo <= limitIso)
      .sort((a, b) => a.data_ultimo_richiamo.localeCompare(b.data_ultimo_richiamo));
  }, [telemarketing]);

  if (dataLoading || loading) {
    return (
      <div className="flex items-center justify-center h-full">
        <RingLoader color="#36d7b7" loading size={100} />
      </div>
    );
  }

  return (
    <>
      <Helmet>
        <title>Dashboard - StudioBP Management</title>
        <meta name="description" content="Dashboard iniziale per ruolo: KPI del Piano Organizzazione, funnel e attività del giorno." />
      </Helmet>
      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.5 }}
        className="space-y-6"
      >
        <div className="flex flex-col md:flex-row justify-between md:items-center gap-3">
          <div>
            <h1 className="text-3xl font-bold text-gray-800 dark:text-white flex items-center gap-3">
              Benvenuto, {currentAgent?.name || user?.email}!
              {userRole === 'super_admin' && (
                <Badge className="bg-purple-600 text-white"><ShieldAlert className="h-3 w-3 mr-1" /> Super Admin</Badge>
              )}
            </h1>
            <p className="mt-1 text-sm text-muted-foreground">
              Ruolo: <strong>{ROLE_LABELS[userRole] || userRole}</strong> · {formatWeekLabel(weekStart)} · {format(new Date(), 'eeee d MMMM yyyy', { locale: it })}
            </p>
          </div>
          {isAdmin && (
            <Button variant="outline" asChild>
              <Link to="/piano-organizzazione">Piano Organizzazione <ArrowRight className="ml-2 h-4 w-4" /></Link>
            </Button>
          )}
        </div>

        {demoMode && <DemoBanner groupsSource={groupsSource} />}

        {/* ---------------- AGENTE ---------------- */}
        {isAgent && (
          <>
            <div className="flex items-center gap-2 text-xl font-bold">
              <Target className="h-6 w-6 text-blue-600" /> I tuoi 12 KPI — {formatWeekLabel(weekStart)}
            </div>
            <KpiGrid dailyRows={myDaily} derived={myDerived || {}} targets={targets} agentId={user?.id} ambito="agente" withChart={false} />
            <LaggingPanel rows={lagging} dayLabel={format(new Date(), 'EEEE', { locale: it })} />
            <SegmentPanel rows={mySegments.rows} nonClassificati={mySegments.nonClassificati} groups={myGroups} />
            <AgentFunnel snapshot={mySnapshot} />
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <TodoPanel todo={todo} agentMap={agentMap} showAgent={false} title="Da fare oggi (tuoi record)" />
              <div className="space-y-6">
                <AppointmentsPanel rows={todaysAppointments} agentMap={agentMap} showAgent={false} />
                <RemindersPanel rows={myReminders} />
                <ReportPanel report={myReport} fridayLabel={fridayLabel} overdue={reportOverdue} />
              </div>
            </div>
            <DailyForm
              weekStart={weekStart}
              dailyRows={myDaily}
              onSave={(row) => saveDaily(user.id, row)}
              manualKeys={MANUAL_KPI_KEYS}
              title="Form giornaliero rapido di oggi"
              description="7 contatori manuali, CRM aggiornato e note: salvataggio con lo stesso meccanismo del Piano (demo locale o tabelle Supabase)."
            />
            <p className="text-xs text-muted-foreground">
              Totale agente = Immobili + Attività Commerciali + non classificati. Nessun livello Agenzia, Telemarketing o confronto tra agenti è visibile al ruolo agente.
            </p>
          </>
        )}

        {/* ---------------- ADMIN / SUPER ADMIN ---------------- */}
        {isAdmin && (
          <>
            <div className="flex items-center gap-2 text-xl font-bold">
              <Activity className="h-6 w-6 text-purple-600" /> Livelli Agenzia e Telemarketing
            </div>
            <FunnelStrip snapshot={globalSnapshot} label="Agenzia — funnel completo (snapshot)" />
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              <StatCard label="Telemarketing — contatti settimana" value={globalSnapshot.contattiTmk} note="proxy: data_ultimo_richiamo" />
              <StatCard label="Primi appuntamenti (proxy)" value={globalSnapshot.primiAppuntamentiProxy} note="conversioni a potenziale; dal go-live" />
              <Card className="border-dashed">
                <CardHeader className="pb-1 pt-3"><CardDescription className="text-xs">Pagamenti attesi / incassati</CardDescription></CardHeader>
                <CardContent className="pb-3"><div className="text-lg font-semibold text-muted-foreground">Dal go-live</div><p className="text-[11px] text-muted-foreground">Nessuna fonte affidabile nel CRM attuale.</p></CardContent>
              </Card>
            </div>

            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-base">Confronto agenti</CardTitle>
                <CardDescription className="text-xs">
                  Media dei 12 KPI (quota massima 100%) e KPI raggiunti. I gruppi sono non esclusivi.
                  drill-down nel Piano Organizzazione.
                </CardDescription>
              </CardHeader>
              <CardContent className="overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Agente</TableHead>
                      <TableHead>Gruppi</TableHead>
                      <TableHead>Avanzamento</TableHead>
                      <TableHead>KPI raggiunti</TableHead>
                      <TableHead>Potenziali / clienti</TableHead>
                      <TableHead>Dettaglio</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {comparison.map((row) => (
                      <TableRow key={row.agent.id}>
                        <TableCell className="font-medium">{row.agent.name || row.agent.email}</TableCell>
                        <TableCell>
                          {row.groups.length
                            ? <Badge variant="secondary">{row.groups.map(gruppoLabel).join(' + ')}</Badge>
                            : <Badge variant="warning">Non classificato</Badge>}
                        </TableCell>
                        <TableCell>{row.media}%</TableCell>
                        <TableCell>{row.raggiunti}/12</TableCell>
                        <TableCell>{row.snapshot.potenzialiAttivi} / {row.snapshot.clientiGestione}</TableCell>
                        <TableCell>
                          <Button variant="ghost" size="sm" asChild>
                            <Link to="/piano-organizzazione">Apri <ArrowRight className="ml-1 h-3 w-3" /></Link>
                          </Button>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
                {!comparison.length && <p className="text-sm text-muted-foreground py-4">Nessun agente con ruolo «agente» presente.</p>}
              </CardContent>
            </Card>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <TodoPanel todo={todo} agentMap={agentMap} showAgent title="Pipeline ferma agenzia" />
              <Card>
                <CardHeader className="pb-2">
                  <CardTitle className="text-base">Pipeline ferma per agente</CardTitle>
                  <CardDescription className="text-xs">Scadute / senza azione / da classificare, conteggiate per agente.</CardDescription>
                </CardHeader>
                <CardContent className="overflow-x-auto">
                  <Table>
                    <TableHeader>
                      <TableRow><TableHead>Agente</TableHead><TableHead>Scadute</TableHead><TableHead>Senza azione</TableHead><TableHead>Da classificare</TableHead></TableRow>
                    </TableHeader>
                    <TableBody>
                      {pipelineByAgent.map(({ agent, todo: item }) => (
                        <TableRow key={agent.id}>
                          <TableCell className="font-medium">{agent.name || agent.email}</TableCell>
                          <TableCell>{item.scadute.length}</TableCell>
                          <TableCell>{item.senzaAzione.length}</TableCell>
                          <TableCell>{item.daClassificare.length}</TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </CardContent>
              </Card>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <Card>
                <CardHeader className="pb-2">
                  <CardTitle className="text-base">Report da valutare</CardTitle>
                  <CardDescription className="text-xs">Settimana corrente e precedente, inviati senza valutazione.</CardDescription>
                </CardHeader>
                <CardContent className="space-y-2">
                  {pendingReports.length ? pendingReports.map((item, index) => (
                    <div key={`${item.agent.id}-${index}`} className="flex justify-between items-center text-sm border-b border-dashed pb-1 last:border-0">
                      <span className="font-medium">{item.agent.name || item.agent.email}</span>
                      <span className="text-xs text-muted-foreground">{item.settimana}</span>
                      <Badge variant="warning">Valutazione pendente</Badge>
                    </div>
                  )) : <p className="text-sm text-muted-foreground">Nessun report in attesa di valutazione.</p>}
                  <Button variant="outline" size="sm" asChild className="mt-2">
                    <Link to="/piano-organizzazione">Vai alle valutazioni <ArrowRight className="ml-2 h-4 w-4" /></Link>
                  </Button>
                </CardContent>
              </Card>
              <Card>
                <CardHeader className="pb-2">
                  <CardTitle className="text-base">Obiettivi correnti</CardTitle>
                  <CardDescription className="text-xs">12 KPI settimanali, lunedì–domenica.</CardDescription>
                </CardHeader>
                <CardContent className="space-y-2 text-sm">
                  <p>Default agente attivi; seed «Immobili» = valori Excel. «Attività Commerciali»: da definire con Simone.</p>
                  <p className="text-xs text-muted-foreground">Gestione obiettivi e gruppi agente: scheda Obiettivi / Gruppi agenti del Piano.</p>
                  <Button variant="outline" size="sm" asChild className="mt-2">
                    <Link to="/piano-organizzazione">Gestisci obiettivi <ArrowRight className="ml-2 h-4 w-4" /></Link>
                  </Button>
                </CardContent>
              </Card>
            </div>

            <AppointmentsPanel rows={todaysAppointments} agentMap={agentMap} showAgent />

            {userRole === 'super_admin' && (
              <Card className="bg-slate-50 dark:bg-slate-900/50">
                <CardHeader className="pb-2">
                  <CardTitle className="text-base flex items-center gap-2"><Key className="h-4 w-4 text-purple-500" /> Activity Monitor (secondario)</CardTitle>
                </CardHeader>
                <CardContent className="grid grid-cols-1 md:grid-cols-3 gap-6">
                  <div>
                    <p className="text-xs text-muted-foreground">Agenti totali: <strong>{agents.length}</strong> · Record totali: <strong>{properties.length + activities.length + telemarketing.length + potentialTobacconists.length + potentialActivities.length}</strong></p>
                    <p className="mt-2 text-xs font-semibold">Ultimi 3 accessi</p>
                    <div className="mt-1 space-y-2">
                      {recentLogins.length ? recentLogins.map((login) => (
                        <div key={login.id} className="text-xs">
                          <span className="font-medium">{login.name}</span> · {login.email}
                          <span className="block text-muted-foreground">{format(parseISO(login.last_sign_in_at), 'dd/MM/yy HH:mm')}</span>
                        </div>
                      )) : <p className="text-xs text-muted-foreground">Nessun accesso recente registrato.</p>}
                    </div>
                  </div>
                  <div className="md:col-span-2 space-y-2">
                    {[
                      { title: 'Immobili', icon: Home, data: properties },
                      { title: 'Attività', icon: Activity, data: activities },
                      { title: 'Telemarketing', icon: Phone, data: telemarketing },
                      { title: 'Potenziali', icon: Users, data: [...potentialActivities, ...potentialTobacconists] },
                    ].map((section) => {
                      const last = [...section.data]
                        .sort((a, b) => new Date(b.created_at || 0) - new Date(a.created_at || 0))
                        .slice(0, 2);
                      return (
                        <div key={section.title}>
                          <p className="text-xs font-semibold flex items-center gap-1"><section.icon className="h-3 w-3" /> {section.title} — ultimi modificati</p>
                          <p className="text-[11px] text-muted-foreground">
                            {last.length ? last.map((row) => `${recordIdentifier(row)} (${agentMap[row.agente_id] || 'N/A'})`).join(' · ') : 'Nessun dato.'}
                          </p>
                        </div>
                      );
                    })}
                  </div>
                </CardContent>
              </Card>
            )}
          </>
        )}

        {/* ---------------- TELEMARKETING ---------------- */}
        {isTelemarketing && (
          <>
            <div className="flex items-center gap-2 text-xl font-bold">
              <Phone className="h-6 w-6 text-orange-500" /> Telemarketing — {formatWeekLabel(weekStart)}
            </div>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              <StatCard label="Lead nuovi (settimana)" value={globalSnapshot.leadNuovi} />
              <StatCard label="Convertiti a potenziale" value={`${globalSnapshot.leadAssegnati} (${globalSnapshot.tassoConversione}%)`} note="snapshot/proxy da stato e convertito_at" />
              <StatCard label="Contatti nella settimana" value={globalSnapshot.contattiTmk} note="proxy: data_ultimo_richiamo" />
            </div>
            <Card className="border-t-4 border-t-orange-500">
              <CardHeader className="pb-2">
                <CardTitle className="text-base flex items-center gap-2"><Clock className="h-4 w-4 text-orange-500" /> Richiami Telemarketing di Oggi</CardTitle>
                <Badge variant="secondary">{telemarketingToday.length}</Badge>
              </CardHeader>
              <CardContent>
                {telemarketingToday.length ? (
                  <Table>
                    <TableHeader><TableRow><TableHead>Contatto</TableHead><TableHead>Note</TableHead></TableRow></TableHeader>
                    <TableBody>
                      {telemarketingToday.map((row) => (
                        <TableRow key={row.id}>
                          <TableCell className="font-medium">{row.nome_azienda || `${row.nome || ''} ${row.cognome || ''}`.trim() || recordIdentifier(row)}</TableCell>
                          <TableCell className="truncate max-w-xs">{row.note || '—'}</TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                ) : <p className="text-sm text-muted-foreground text-center py-6">Nessun richiamo programmato per oggi.</p>}
              </CardContent>
            </Card>
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-base">Contatti / richiami imminenti</CardTitle>
                <CardDescription className="text-xs">Entro 7 giorni, in base a data_ultimo_richiamo (unico campo disponibile).</CardDescription>
              </CardHeader>
              <CardContent className="space-y-1">
                {telemarketingSoon.length ? telemarketingSoon.slice(0, 8).map((row) => (
                  <div key={row.id} className="flex justify-between text-sm border-b border-dashed pb-1 last:border-0">
                    <span className="font-medium truncate max-w-[240px]">{row.nome_azienda || `${row.nome || ''} ${row.cognome || ''}`.trim() || recordIdentifier(row)}</span>
                    <span className="text-xs text-muted-foreground">{formatDateIt(row.data_ultimo_richiamo)}</span>
                  </div>
                )) : <p className="text-sm text-muted-foreground">Nessun contatto imminente registrato.</p>}
              </CardContent>
            </Card>
            <Alert>
              <Info className="h-4 w-4" />
              <AlertDescription>
                Nessun KPI agente, nessun accesso al Piano Organizzazione: conversione e primo appuntamento
                sono proxy dallo stato dei record. Primo appuntamento reale e pagamenti: dal go-live.
              </AlertDescription>
            </Alert>
          </>
        )}

        <p className="text-xs text-muted-foreground">
          Dati di riferimento: settimana {formatDateIt(getWeekDays(weekStart)[0])} — {formatDateIt(getWeekDays(weekStart)[6])}.
          Formato date italiano (gg/mm/aaaa).
        </p>
      </motion.div>
    </>
  );
};

export default DashboardPage;
