import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Helmet } from 'react-helmet-async';
import { addDays, format } from 'date-fns';
import it from 'date-fns/locale/it';
import {
  AlertTriangle,
  Check,
  ChevronLeft,
  ChevronRight,
  Info,
  RefreshCw,
  Save,
  Send,
  Target,
} from 'lucide-react';
import { useData } from '@/contexts/DataContext';
import { useAuth } from '@/contexts/SupabaseAuthContext';
import { usePianoOrganizzazione } from '@/hooks/usePianoOrganizzazione';
import { useToast } from '@/components/ui/use-toast';
import DailyForm from '@/components/piano/DailyForm';
import KpiGrid, { FonteBadge } from '@/components/piano/KpiGrid';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Textarea } from '@/components/ui/textarea';
import {
  FASI_PRATICA,
  GRUPPI_AGENTE,
  KPI_LIST,
  LIVELLI,
  REPORT_FIELDS,
  agentGroupsOf,
  gruppoLabel,
  averageTransitionDays,
  computeDerivedKpis,
  emptyReport,
  formatDateIt,
  formatWeekLabel,
  funnelSnapshot,
  getWeekDays,
  getWeekStart,
  percentage,
  progressTone,
  salesState,
  segmentCounts,
  segmentOf,
  sumWeek,
  targetFor,
} from '@/lib/pianoOrganizzazione';

const NO_VALUE = '__nessuno__';
const todayIso = format(new Date(), 'yyyy-MM-dd');

const StatoReportBadge = ({ stato }) => {
  if (stato === 'valutato') return <Badge variant="default">Valutato</Badge>;
  if (stato === 'inviato') return <Badge variant="success">Inviato</Badge>;
  return <Badge variant="secondary">Bozza</Badge>;
};

const ClientiTable = ({ rows, overrides, localOnly, onSave }) => {
  const [drafts, setDrafts] = useState({});
  const [savingId, setSavingId] = useState(null);

  const valueFor = (row, field) => {
    const key = `${row.__table}:${row.id}`;
    return overrides[key]?.fields?.[field] ?? overrides[key]?.[field] ?? row[field] ?? '';
  };

  const updateDraft = (row, field, value) => {
    const key = `${row.__table}:${row.id}`;
    setDrafts((prev) => ({ ...prev, [key]: { ...(prev[key] || {}), [field]: value } }));
  };

  const handleSave = async (row) => {
    const key = `${row.__table}:${row.id}`;
    setSavingId(key);
    try {
      await onSave(row.__table, row.id, drafts[key] || {});
      setDrafts((prev) => ({ ...prev, [key]: {} }));
    } finally { setSavingId(null); }
  };

  if (!rows.length) return <p className="text-sm text-muted-foreground">Nessun cliente in gestione.</p>;

  return (
    <div className="space-y-2">
      {localOnly && (
        <Alert className="bg-amber-50 border-amber-200 dark:bg-amber-950/30">
          <Info className="h-4 w-4" />
          <AlertDescription>
            Colonne nuove non presenti o demo: le modifiche restano solo in questo browser
            (localStorage); nessuna scrittura va sul database vero.
          </AlertDescription>
        </Alert>
      )}
      <div className="border rounded-md overflow-x-auto">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Tipo</TableHead>
              <TableHead>Codice / Numero</TableHead>
              <TableHead>Indirizzo / Città</TableHead>
              <TableHead>Cliente</TableHead>
              <TableHead>Stato</TableHead>
              <TableHead>Fase pratica</TableHead>
              <TableHead>Prossima azione</TableHead>
              <TableHead>Scadenza</TableHead>
              <TableHead>Rischio blocco</TableHead>
              <TableHead />
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((row) => {
              const key = `${row.__table}:${row.id}`;
              const fase = drafts[key]?.fase_pratica ?? valueFor(row, 'fase_pratica');
              const azione = drafts[key]?.prossima_azione ?? valueFor(row, 'prossima_azione');
              const scadenza = drafts[key]?.scadenza_azione ?? valueFor(row, 'scadenza_azione');
              const rischio = drafts[key]?.rischio_blocco ?? valueFor(row, 'rischio_blocco');
              return (
                <TableRow key={key} className={salesState(row) ? 'bg-green-50 dark:bg-green-950/20' : ''}>
                  <TableCell><Badge variant="outline" className="whitespace-nowrap">{row.__table === 'properties' ? 'Immobile' : 'Attività'}</Badge></TableCell>
                  <TableCell className="whitespace-nowrap text-xs">{`${row.codice || ''} / ${row.numero || ''}`}</TableCell>
                  <TableCell className="text-xs">{`${row.indirizzo || ''}${row.citta ? `, ${row.citta}` : ''}`}</TableCell>
                  <TableCell className="text-xs">{`${row.nome_proprietario || ''} ${row.cognome_proprietario || ''}`.trim() || '—'}</TableCell>
                  <TableCell className="text-xs">{row.stato || '—'}</TableCell>
                  <TableCell>
                    <Select value={fase || NO_VALUE} onValueChange={(v) => updateDraft(row, 'fase_pratica', v === NO_VALUE ? '' : v)}>
                      <SelectTrigger className="h-8 w-36"><SelectValue placeholder="da classificare" /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value={NO_VALUE}>da classificare</SelectItem>
                        {FASI_PRATICA.map((f) => <SelectItem key={f} value={f}>{f}</SelectItem>)}
                      </SelectContent>
                    </Select>
                    {!fase && <Badge variant="outline" className="mt-1">da classificare</Badge>}
                  </TableCell>
                  <TableCell>
                    <Input className="h-8 w-44" value={azione} placeholder="Prossima azione"
                      onChange={(e) => updateDraft(row, 'prossima_azione', e.target.value)} />
                    {!azione && <span className="text-[10px] text-amber-600">azione mancante</span>}
                  </TableCell>
                  <TableCell>
                    <Input type="date" className="h-8 w-36" value={scadenza}
                      onChange={(e) => updateDraft(row, 'scadenza_azione', e.target.value)} />
                    {scadenza && scadenza < todayIso && <span className="text-[10px] text-red-600">scaduta</span>}
                  </TableCell>
                  <TableCell>
                    <Input className="h-8 w-40" value={rischio} placeholder="Rischio"
                      onChange={(e) => updateDraft(row, 'rischio_blocco', e.target.value)} />
                  </TableCell>
                  <TableCell>
                    <Button size="sm" onClick={() => handleSave(row)} disabled={savingId === key}>
                      <Save className="h-4 w-4" />
                    </Button>
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </div>
    </div>
  );
};

const PotenzialiList = ({ rows }) => {
  if (!rows.length) return <p className="text-sm text-muted-foreground">Nessun potenziale assegnato.</p>;
  return (
    <div className="border rounded-md overflow-x-auto">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Tipo</TableHead><TableHead>Nome</TableHead><TableHead>Stato</TableHead>
            <TableHead>Richiamo</TableHead><TableHead>Segmento</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((row) => {
            const richiamo = row.data_ultimo_richiamo || row.data_richiamo || row.data_presa_in_carico;
            return (
              <TableRow key={`${row.__table}:${row.id}`}>
                <TableCell className="text-xs">{row.__table === 'potential_tobacconists' ? 'Tabaccheria' : 'Acq/Vend'}</TableCell>
                <TableCell className="text-xs">{`${row.nome || ''} ${row.cognome || ''}`.trim() || row.nome_azienda || '—'}</TableCell>
                <TableCell className="text-xs">{row.stato || '—'}</TableCell>
                <TableCell className="text-xs">
                  {richiamo ? formatDateIt(richiamo) : <Badge variant="warning">senza richiamo</Badge>}
                  {richiamo && richiamo < format(new Date(), 'yyyy-MM-dd') && <Badge variant="destructive" className="ml-1">scaduto</Badge>}
                </TableCell>
                <TableCell className="text-xs">{segmentOf(row) === 'immobili' ? 'Immobili' : segmentOf(row) === 'attivita' ? 'Attività' : 'Non classificati'}</TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
    </div>
  );
};

const FunnelPanel = ({ snapshot, events, isAdmin, emptyCrm }) => (
  <Card>
    <CardHeader className="pb-2">
      <CardTitle className="text-base">Funnel {isAdmin ? 'studio completo' : 'personale'}</CardTitle>
      <CardDescription>Derivato da dati CRM reali in sola lettura: nessun numero inventato.</CardDescription>
    </CardHeader>
    <CardContent className="space-y-3">
      {emptyCrm && (
        <Alert>
          <Info className="h-4 w-4" />
          <AlertDescription>Le liste CRM sono vuote: i valori derivati sono zero. La fonte resta il CRM.</AlertDescription>
        </Alert>
      )}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-2 text-sm">
        {[
          ['Lead nuovi (TMK)', snapshot.leadNuovi],
          ['Lead convertiti', snapshot.leadAssegnati],
          ['Tasso conversione', `${snapshot.tassoConversione}%`],
          ['Potenziali nuovi', snapshot.potenzialiNuovi],
          ...(isAdmin ? [
            ['Potenziali tabacchi', snapshot.potenzialiTabacchi],
            ['Potenziali acq/vend', snapshot.potenzialiAcqVend],
          ] : []),
          ['Potenziali attivi', snapshot.potenzialiAttivi],
          ['Acquisizioni', snapshot.acquisizioni],
          ...(isAdmin ? [
            ['Acquisizioni attività', snapshot.acquisizioniAttivita],
            ['Acquisizioni immobili', snapshot.acquisizioniImmobili],
          ] : []),
          ['Clienti in gestione', snapshot.clientiGestione],
          ['Vendite concluse', snapshot.venditeConcluse],
          ['Pipeline ferma', snapshot.pipelineFerma],
        ].map(([label, value]) => (
          <div key={label} className="border rounded p-2">
            <div className="text-xs text-muted-foreground">{label}</div>
            <div className="font-semibold">{value}</div>
          </div>
        ))}
      </div>
      <p className="text-xs text-muted-foreground">
        Vendite concluse = stato/fase che matcha vendut|chius|rogit|conclus o data_vendita.
        La data di vendita non esiste ancora nei dati attuali: il conteggio è uno snapshot.
        Lead telemarketing è studio-level: l’eventuale agente_id nel CRM non viene usato per i KPI.
        Nuovi lead: created_at con fallback dichiarato a data_primo_contatto/data_ultimo_richiamo;
       Conversioni e tasso sono snapshot, non somme di stadi.
      </p>
      <div className="border-t pt-2">
        <h4 className="text-sm font-semibold">Tempi medi di passaggio</h4>
        {events.length ? (
          <p className="text-xs text-muted-foreground">
            lead→potenziale: {averageTransitionDays(events, 'lead', 'lead_convertito_potenziale') ?? 'dal go-live'} giorni ·
            potenziale→acquisizione: {averageTransitionDays(events, 'potenziale', 'acquisizione_conto_vendita') ?? 'dal go-live'} giorni ·
            acquisizione→vendita: {averageTransitionDays(events, 'acquisizione', 'vendita_conclusa') ?? 'dal go-live'} giorni
          </p>
        ) : (
          <p className="text-xs text-muted-foreground">
            Misurabili dal go-live con la tabella eventi (`crm_funnel_events`): oggi non esiste, nessun numero stimato.
          </p>
        )}
      </div>
    </CardContent>
  </Card>
);

const ReportForm = ({ report, onSave, onValuta, admin, valutazioneBusy }) => {
  const [draft, setDraft] = useState(() => emptyReport(report?.settimana || todayIso));
  const [saving, setSaving] = useState(false);
  const [valutazione, setValutazione] = useState(String(report?.valutazione ?? ''));
  const [commento, setCommento] = useState(report?.commento_responsabile || '');

  useEffect(() => {
    setDraft({ ...emptyReport(report?.settimana || todayIso), ...(report || {}) });
    setValutazione(String(report?.valutazione ?? ''));
    setCommento(report?.commento_responsabile || '');
  }, [report]);

  const submit = async (stato) => {
    setSaving(true);
    try { await onSave({ ...draft, stato }, stato); }
    finally { setSaving(false); }
  };

  return (
    <Card>
      <CardHeader className="pb-3">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <div>
            <CardTitle className="text-base">Report settimanale</CardTitle>
            <CardDescription>Compila entro venerdì alle 17:00.</CardDescription>
          </div>
          <StatoReportBadge stato={report?.stato || 'bozza'} />
        </div>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {REPORT_FIELDS.map((field) => (
            <div key={field.key} className="space-y-1">
              <Label htmlFor={`report-${field.key}`} className="text-xs">{field.label}</Label>
              <Textarea id={`report-${field.key}`} rows={2} value={draft[field.key] || ''}
                onChange={(e) => setDraft((prev) => ({ ...prev, [field.key]: e.target.value }))} />
            </div>
          ))}
        </div>
        <div className="flex gap-2 flex-wrap">
          <Button variant="outline" onClick={() => submit('bozza')} disabled={saving}><Save className="mr-2 h-4 w-4" /> Salva bozza</Button>
          <Button onClick={() => submit('inviato')} disabled={saving}><Send className="mr-2 h-4 w-4" /> Invia report</Button>
        </div>
        <div className="border-t pt-4 space-y-2">
          <h4 className="text-sm font-semibold">Valutazione responsabile</h4>
          {admin ? (
            <>
              <div className="max-w-xs space-y-1">
                <Label htmlFor="report-valutazione">Valutazione (1–5)</Label>
                <Select value={valutazione || NO_VALUE} onValueChange={setValutazione}>
                  <SelectTrigger id="report-valutazione"><SelectValue placeholder="Seleziona" /></SelectTrigger>
                  <SelectContent>{[1, 2, 3, 4, 5].map((v) => <SelectItem key={v} value={String(v)}>{v}</SelectItem>)}</SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <Label htmlFor="report-commento">Commento</Label>
                <Textarea id="report-commento" rows={2} value={commento} onChange={(e) => setCommento(e.target.value)} />
              </div>
              <Button variant="outline" disabled={valutazioneBusy}
                onClick={() => onValuta(valutazione === NO_VALUE ? null : Number(valutazione), commento)}>
                <Check className="mr-2 h-4 w-4" /> Salva valutazione
              </Button>
            </>
          ) : (
            <p className="text-sm text-muted-foreground">
              Valutazione: {report?.valutazione ?? '—'} / 5 — {report?.commento_responsabile || 'Nessun commento'}
            </p>
          )}
        </div>
      </CardContent>
    </Card>
  );
};

const AgentView = ({
  agent, weekStart, dailyRows, report, targets, crm, overrides, localOnly,
  onSaveDaily, onSaveReport, onSaveValutazione, onSaveCrm, admin, valutazioneBusy, manualKeys, groups = [],
}) => {
  const [livello, setLivello] = useState('agente');
  useEffect(() => {
    if (livello !== 'agente' && !groups.includes(livello)) setLivello('agente');
  }, [groups, livello]);
  const { derived, snapshot, clients, potentials, emptyCrm, events } = crm;
  const segmentClients = livello === 'immobili'
    ? clients.filter((row) => row.__segment === 'immobili')
    : livello === 'attivita'
      ? clients.filter((row) => row.__segment === 'attivita')
      : clients;
  const segmentPotentials = livello === 'immobili'
    ? potentials.filter((row) => row.__segment === 'immobili')
    : livello === 'attivita'
      ? potentials.filter((row) => row.__segment === 'attivita')
      : potentials;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-sm font-medium">Livello:</span>
        <Select value={livello} onValueChange={setLivello}>
          <SelectTrigger className="w-64"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="agente">Agente (totale — solo propri KPI)</SelectItem>
            {GRUPPI_AGENTE.filter((g) => groups.includes(g.key)).map((g) => (
              <SelectItem key={g.key} value={g.key}>{g.label}</SelectItem>
            ))}
          </SelectContent>
        </Select>
        {!groups.length && (
          <span className="text-xs text-amber-600">Agente non classificato: l’admin deve assegnare i gruppi in Piano Organizzazione. Nessun segmento dedotto.</span>
        )}
        {livello !== 'agente' && (
          <span className="text-xs text-muted-foreground">Non classificati esclusi dal segmento, conteggiati nel totale: {snapshot.nonClassificati}</span>
        )}
      </div>
      <FunnelPanel snapshot={snapshot} events={events} isAdmin={false} emptyCrm={emptyCrm} />
      <KpiGrid dailyRows={dailyRows} derived={derived} targets={targets} agentId={agent?.id} ambito={livello === 'agente' ? 'agente' : livello} />
      {livello === 'agente' && (
        <DailyForm weekStart={weekStart} dailyRows={dailyRows} onSave={(row) => onSaveDaily(agent.id, row)} manualKeys={manualKeys} />
      )}
      {livello === 'agente' && (
        <p className="text-xs text-muted-foreground">Contatori manuali solo a livello Agente: il form non chiede il segmento.</p>
      )}
      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-base">Clienti in gestione</CardTitle>
          <CardDescription>Properties + attività commerciali assegnate a {agent?.name || 'questo agente'}.</CardDescription>
        </CardHeader>
        <CardContent><ClientiTable rows={segmentClients} overrides={overrides} localOnly={localOnly} onSave={onSaveCrm} /></CardContent>
      </Card>
      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-base">Potenziali propri</CardTitle>
          <CardDescription>Sola lettura in MVP; collegamento alla sezione Potenziali del CRM.</CardDescription>
        </CardHeader>
        <CardContent><PotenzialiList rows={segmentPotentials} /></CardContent>
      </Card>
      <ReportForm
        report={report} admin={admin} valutazioneBusy={valutazioneBusy}
        onSave={(data, stato) => onSaveReport(agent.id, data, stato)}
        onValuta={(v, commento) => onSaveValutazione(agent.id, v, commento)}
      />
    </div>
  );
};

const ConfrontoAgenti = ({ agents, dailyByAgent, reportsByAgent, targets, crmByAgent, onSelect }) => {
  if (!agents.length) return <p className="text-sm text-muted-foreground">Nessun agente (role = agente) presente.</p>;
  return (
    <div className="border rounded-md overflow-x-auto">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Agente</TableHead>
            {KPI_LIST.map((kpi) => <TableHead key={kpi.key} className="text-right whitespace-nowrap">{kpi.label}</TableHead>)}
            <TableHead>Media %</TableHead><TableHead>Report</TableHead><TableHead>Valutazione</TableHead><TableHead />
          </TableRow>
        </TableHeader>
        <TableBody>
          {agents.map((agent) => {
            const rows = dailyByAgent[agent.id] || [];
            const derived = crmByAgent[agent.id]?.derived || {};
            const percents = KPI_LIST.map((kpi) => percentage(
              kpi.fonte === 'Manuale' ? sumWeek(rows, kpi.key) : (derived[kpi.key] || 0),
              targetFor(targets, agent.id, kpi.key).obiettivo
            ));
            const media = Math.round(percents.reduce((a, b) => a + b, 0) / percents.length);
            return (
              <TableRow key={agent.id}>
                <TableCell className="whitespace-nowrap font-medium">{agent.name || agent.email || 'Agente'}</TableCell>
                {percents.map((percent, index) => {
                  const tone = progressTone(percent);
                  return <TableCell key={KPI_LIST[index].key} className={`text-right text-xs ${tone.text}`}>{percent}%</TableCell>;
                })}
                <TableCell className="font-semibold">{media}%</TableCell>
                <TableCell><StatoReportBadge stato={reportsByAgent[agent.id]?.stato || 'bozza'} /></TableCell>
                <TableCell>{reportsByAgent[agent.id]?.valutazione ?? '—'}</TableCell>
                <TableCell><Button size="sm" variant="outline" onClick={() => onSelect(agent.id)}>Dettaglio</Button></TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
    </div>
  );
};

const ConfrontoSegmenti = ({ counts }) => (
  <Card>
    <CardHeader className="pb-2">
      <CardTitle className="text-base">Confronto segmenti (senza doppio conteggio)</CardTitle>
      <CardDescription>Totale agente = Immobili + Attività Commerciali + Non classificati.</CardDescription>
    </CardHeader>
    <CardContent>
      <div className="border rounded-md overflow-x-auto">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Segmento</TableHead><TableHead className="text-right">Potenziali</TableHead>
              <TableHead className="text-right">Nuovi potenziali</TableHead><TableHead className="text-right">Clienti</TableHead>
              <TableHead className="text-right">Acquisizioni</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {[
              ['immobili', 'Immobili'], ['attivita', 'Attività Commerciali'], ['non_classificati', 'Non classificati'],
            ].map(([key, label]) => (
              <TableRow key={key}>
                <TableCell className="font-medium">{label}</TableCell>
                <TableCell className="text-right">{counts[key].potenziali}</TableCell>
                <TableCell className="text-right">{counts[key].potenzialiNuovi}</TableCell>
                <TableCell className="text-right">{counts[key].clienti}</TableCell>
                <TableCell className="text-right">{counts[key].acquisizioni}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    </CardContent>
  </Card>
);

const LivekpiPanel = ({ title, snapshot, derived, targets, ambito, agentId }) => (
  <Card>
    <CardHeader className="pb-2"><CardTitle className="text-base">{title}</CardTitle></CardHeader>
    <CardContent>
      <KpiGrid dailyRows={[]} derived={derived} targets={targets} agentId={agentId} ambito={ambito} />
      <p className="mt-2 text-xs text-muted-foreground">
        Snapshot funnel: lead nuovi {snapshot.leadNuovi}, conversioni {snapshot.leadAssegnati} ({snapshot.tassoConversione}%),
        potenziali {snapshot.potenzialiNuovi}, acquisizioni {snapshot.acquisizioni}, clienti {snapshot.clientiGestione},
        vendite {snapshot.venditeConcluse}.
      </p>
    </CardContent>
  </Card>
);

const GruppiAgentiTab = ({ agents, overrides, sourceInDb, onSave }) => {
  const [drafts, setDrafts] = useState(() => Object.fromEntries(
    agents.map((agent) => [agent.id, agentGroupsOf(agent, overrides)])
  ));
  const [busy, setBusy] = useState(null);

  useEffect(() => {
    setDrafts(Object.fromEntries(agents.map((agent) => [agent.id, agentGroupsOf(agent, overrides)])));
  }, [agents, overrides]);

  if (!agents.length) return <p className="text-sm text-muted-foreground">Nessun agente con ruolo «agente» presente.</p>;

  const toggle = (agentId, key) => setDrafts((prev) => {
    const current = prev[agentId] || [];
    return {
      ...prev,
      [agentId]: current.includes(key) ? current.filter((g) => g !== key) : [...current, key],
    };
  });

  const salva = async (agent) => {
    setBusy(agent.id);
    try { await onSave(agent.id, drafts[agent.id] || []); }
    finally { setBusy(null); }
  };

  const nonClassificati = agents.filter((agent) => !(drafts[agent.id] || []).length).length;

  return (
    <div className="space-y-4">
      <Alert>
        <Info className="h-4 w-4" />
        <AlertDescription>
          I gruppi sono multi-valore e non esclusivi: un agente può gestire immobili e attività commerciali.
          {sourceInDb
            ? ' Le colonne su agents esistono: il salvataggio va sul database vero.'
            : ' Colonne non presenti o demo: il salvataggio resta solo in questo browser (localStorage), dichiarato e mai sul DB vero.'}
          {nonClassificati > 0 && ` Agent non classificati: ${nonClassificati}. Nessun gruppo viene indovinato dal nome.`}
        </AlertDescription>
      </Alert>
      <div className="border rounded-md overflow-x-auto">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Agente</TableHead>
              {GRUPPI_AGENTE.map((g) => <TableHead key={g.key}>{gruppoLabel(g.key)}</TableHead>)}
              <TableHead>Stato</TableHead><TableHead />
            </TableRow>
          </TableHeader>
          <TableBody>
            {agents.map((agent) => {
              const groups = drafts[agent.id] || [];
              return (
                <TableRow key={agent.id}>
                  <TableCell className="whitespace-nowrap font-medium">{agent.name || agent.email || 'Agente'}</TableCell>
                  {GRUPPI_AGENTE.map((g) => (
                    <TableCell key={g.key}>
                      <div className="flex items-center space-x-2">
                        <Checkbox
                          id={`gruppo-${agent.id}-${g.key}`}
                          checked={groups.includes(g.key)}
                          onCheckedChange={() => toggle(agent.id, g.key)}
                        />
                        <Label htmlFor={`gruppo-${agent.id}-${g.key}`} className="text-xs">Gestisce</Label>
                      </div>
                    </TableCell>
                  ))}
                  <TableCell>
                    {groups.length
                      ? <Badge variant="secondary">{groups.map(gruppoLabel).join(' + ')}</Badge>
                      : <Badge variant="warning">Non classificato</Badge>}
                  </TableCell>
                  <TableCell>
                    <Button size="sm" onClick={() => salva(agent)} disabled={busy === agent.id}>
                      <Save className="mr-1 h-4 w-4" /> Salva
                    </Button>
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </div>
    </div>
  );
};

const ObiettiviTab = ({ agents, targets, demoMode, onSave }) => {
  const [ambito, setAmbito] = useState('agente');
  const [overrideAgent, setOverrideAgent] = useState(NO_VALUE);
  const [draft, setDraft] = useState({});
  const current = ambito === 'agente' && overrideAgent !== NO_VALUE
    ? (targets.overrides[overrideAgent] || targets.default)
    : (targets.byScope?.[`${ambito}:default`] || targets.default);
  const currentTargets = JSON.stringify(current);

  useEffect(() => {
    const values = JSON.parse(currentTargets);
    setDraft(Object.fromEntries(KPI_LIST.map((kpi) => [kpi.key, {
      obiettivo: values[kpi.key]?.obiettivo ?? kpi.target,
      descrizione: values[kpi.key]?.descrizione ?? kpi.description,
    }])));
  }, [currentTargets]);

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3 max-w-xl">
        <div className="space-y-1">
          <Label>Ambito</Label>
          <Select value={ambito} onValueChange={setAmbito}>
            <SelectTrigger><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="agente">Agente</SelectItem><SelectItem value="immobili">Immobili</SelectItem>
              <SelectItem value="attivita">Attività</SelectItem><SelectItem value="telemarketing">Telemarketing</SelectItem>
              <SelectItem value="agenzia">Agenzia</SelectItem>
            </SelectContent>
          </Select>
        </div>
        {ambito === 'agente' && (
          <div className="space-y-1">
            <Label>Override per agente</Label>
            <Select value={overrideAgent} onValueChange={setOverrideAgent}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value={NO_VALUE}>Default per tutti</SelectItem>
                {agents.map((a) => <SelectItem key={a.id} value={a.id}>{a.name || a.email || 'Agente'}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
        )}
      </div>
      <p className="text-xs text-muted-foreground">
        Seed Excel per «agente» e «immobili» (12 KPI). Obiettivi «attività», telemarketing e agenzia:
        decisione aperta di Simone; UI predisposta se le righe esistono, altrimenti si usano i default agente.
      </p>
      <div className="border rounded-md overflow-x-auto">
        <Table>
          <TableHeader><TableRow><TableHead>KPI</TableHead><TableHead>Obiettivo</TableHead><TableHead>Definizione</TableHead></TableRow></TableHeader>
          <TableBody>
            {KPI_LIST.map((kpi) => (
              <TableRow key={kpi.key}>
                <TableCell className="text-sm font-medium whitespace-nowrap">{kpi.label} <FonteBadge fonte={kpi.fonte} /></TableCell>
                <TableCell>
                  <Input type="number" min="0" className="h-8 w-24"
                    value={draft[kpi.key]?.obiettivo ?? kpi.target}
                    onChange={(e) => setDraft((prev) => ({ ...prev, [kpi.key]: { ...prev[kpi.key], obiettivo: Math.max(0, Number(e.target.value) || 0) } }))} />
                </TableCell>
                <TableCell>
                  <Textarea rows={2} className="min-w-[320px]" value={draft[kpi.key]?.descrizione ?? ''}
                    onChange={(e) => setDraft((prev) => ({ ...prev, [kpi.key]: { ...prev[kpi.key], descrizione: e.target.value } }))} />
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
      <Button onClick={() => onSave(overrideAgent === NO_VALUE ? null : overrideAgent, draft, ambito)}>
        <Save className="mr-2 h-4 w-4" /> Salva obiettivi
      </Button>
      {demoMode && <p className="text-xs text-muted-foreground">Salvataggio demo: solo in questo browser.</p>}
    </div>
  );
};

const PianoOrganizzazionePage = () => {
  const { user, userRole } = useAuth();
  const { agents, properties, activities, potentialActivities, potentialTobacconists, telemarketing, appointments } = useData();
  const { toast } = useToast();
  const [weekStart, setWeekStart] = useState(() => getWeekStart(new Date()));
  const [adminAgent, setAdminAgent] = useState(null);
  const [adminLevel, setAdminLevel] = useState('agenzia');
  const [adminTab, setAdminTab] = useState('confronto');
  const [valutazioneBusy, setValutazioneBusy] = useState(false);

  const allowed = ['admin', 'agente', 'super_admin'].includes(userRole);
  const admin = ['admin', 'super_admin'].includes(userRole);
  const agenti = useMemo(() => (agents || []).filter((a) => a?.role === 'agente'), [agents]);
  const agentIds = useMemo(() => agenti.map((a) => a.id), [agenti]);
  const agentIdsKey = agentIds.join(',');

  const crmData = useMemo(() => ({
    telemarketing: telemarketing || [],
    potentialActivities: potentialActivities || [],
    potentialTobacconists: potentialTobacconists || [],
    activities: activities || [],
    properties: properties || [],
    appointments: appointments || [],
  }), [telemarketing, potentialActivities, potentialTobacconists, activities, properties, appointments]);

  const piano = usePianoOrganizzazione(weekStart, crmData);
  const {
    loading, demoMode, dailyByAgent, reportsByAgent, targets, events, crmOverrides,
    crmColumnsAvailable, groupOverrides, setDemoAgentIds, saveDaily, saveReport,
    saveValutazione, saveTargets, saveCrmTracking, saveAgentGroups, refresh,
  } = piano;

  useEffect(() => {
    setDemoAgentIds(agentIdsKey ? agentIdsKey.split(',') : []);
  }, [agentIdsKey, setDemoAgentIds]);

  const derivedFor = useCallback((agentId = null) => computeDerivedKpis({ ...crmData, weekStart, agentId, events }), [crmData, weekStart, events]);
  const snapshotFor = useCallback((agentId = null) => funnelSnapshot({ ...crmData, weekStart, agentId }), [crmData, weekStart]);
  const crmFor = useCallback((agentId) => {
    const clients = [
      ...crmData.properties.map((r) => ({ ...r, __table: 'properties', __segment: 'immobili' })),
      ...crmData.activities.map((r) => ({ ...r, __table: 'commercial_activities', __segment: 'attivita' })),
    ].filter((row) => row.agente_id === agentId);
    const potentials = [
      ...crmData.potentialActivities.map((r) => ({ ...r, __table: 'potential_activities', __segment: segmentOf(r) })),
      ...crmData.potentialTobacconists.map((r) => ({ ...r, __table: 'potential_tobacconists', __segment: 'attivita' })),
    ].filter((row) => row.agente_id === agentId);
    const emptyCrm = !clients.length && !potentials.length
      && !crmData.telemarketing.length && !crmData.appointments.length;
    return {
      derived: derivedFor(agentId), snapshot: snapshotFor(agentId), clients, potentials,
      emptyCrm, events: events.filter((e) => !agentId || e.agente_id === agentId),
    };
  }, [crmData, derivedFor, snapshotFor, events]);

  const crmByAgent = useMemo(() => Object.fromEntries(agentIds.map((id) => [id, crmFor(id)])), [agentIds, crmFor]);
  const globalSnapshot = useMemo(() => snapshotFor(null), [snapshotFor]);
  const segmentCountsValue = useMemo(() => segmentCounts({ ...crmData, weekStart }), [crmData, weekStart]);
  const agentViewId = admin ? (adminAgent || agentIds[0] || user?.id) : user?.id;
  const agentView = useMemo(() => agenti.find((a) => a.id === agentViewId) || agenti[0]
    || (admin ? null : { id: user?.id, name: 'Il mio account' }),
  [agenti, agentViewId, admin, user?.id]);
  const groupsFor = useCallback((agent) => agentGroupsOf(agent, groupOverrides), [groupOverrides]);
  const agentViewGroups = useMemo(() => groupsFor(agentView), [agentView, groupsFor]);
  const manualKeys = KPI_LIST.filter((k) => k.fonte === 'Manuale').map((k) => k.key);

  const notify = useCallback((result, okMessage) => {
    if (result?.error) toast({ title: 'Errore', description: result.error.message || 'Operazione non riuscita.', variant: 'destructive' });
    else toast({ title: 'Successo', description: result?.local ? 'Salvato solo in questo browser (demo/local columns).' : okMessage });
  }, [toast]);

  const shiftWeek = (delta) => setWeekStart((prev) => {
    const base = typeof prev === 'string' ? new Date(prev) : prev;
    return getWeekStart(addDays(base, delta * 7));
  });

  if (!allowed) return (
    <div className="p-6">
      <Alert variant="destructive" className="max-w-lg">
        <AlertTriangle className="h-4 w-4" />
        <AlertTitle>Sezione non disponibile</AlertTitle>
        <AlertDescription>Il Piano Organizzazione non è disponibile per il tuo ruolo.</AlertDescription>
      </Alert>
    </div>
  );

  return (
    <>
      <Helmet>
        <title>Piano Organizzazione - CRM Studio BP</title>
        <meta name="description" content="KPI settimanali, funnel e piano di organizzazione per agenzie e agenti." />
      </Helmet>
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-3xl font-bold text-gray-800 dark:text-white flex items-center gap-2"><Target className="h-7 w-7" /> Piano Organizzazione</h1>
            <p className="mt-1 text-sm text-muted-foreground">KPI, funnel e report — settimana lunedì–domenica, report entro venerdì 17:00.</p>
          </div>
          <div className="flex items-center gap-2">
            <Button variant="outline" size="icon" onClick={() => shiftWeek(-1)} aria-label="Settimana precedente"><ChevronLeft className="h-4 w-4" /></Button>
            <span className="min-w-[240px] text-center text-sm font-semibold">{formatWeekLabel(weekStart)}</span>
            <Button variant="outline" size="icon" onClick={() => shiftWeek(1)} aria-label="Settimana successiva"><ChevronRight className="h-4 w-4" /></Button>
            <Button variant="ghost" size="icon" onClick={refresh} aria-label="Aggiorna dati" title="Aggiorna dati"><RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} /></Button>
          </div>
        </div>

        {demoMode && (
          <Alert className="bg-amber-50 border-amber-200 dark:bg-amber-950/30">
            <Info className="h-4 w-4" />
            <div>
              <AlertTitle>Modalità demo locale attiva</AlertTitle>
              <AlertDescription>
                Le tabelle del Piano non sono ancora state create: i contatori manuali sono simulati e salvati
                solo in questo browser. Nessuna scrittura va sul database vero.
                I KPI derivati e il funnel usano i dati CRM reali già caricati, in sola lettura
                («Funnel: dati CRM reali, sola lettura»).
              </AlertDescription>
            </div>
          </Alert>
        )}
        {loading && <p className="text-sm text-muted-foreground">Caricamento dati…</p>}
        {!agenti.length && (
          <Alert><Info className="h-4 w-4" /><AlertDescription>Non ci sono agenti immobiliari (ruolo “agente”) su cui mostrare il piano.</AlertDescription></Alert>
        )}

        {admin ? (
          <Tabs value={adminTab} onValueChange={setAdminTab}>
            <TabsList>
              <TabsTrigger value="confronto">Confronto agenti</TabsTrigger>
              <TabsTrigger value="livelli">5 livelli</TabsTrigger>
              <TabsTrigger value="dettaglio">Dettaglio agente</TabsTrigger>
              <TabsTrigger value="gruppi">Gruppi agenti</TabsTrigger>
              <TabsTrigger value="obiettivi">Obiettivi</TabsTrigger>
            </TabsList>
            <TabsContent value="confronto" className="space-y-4">
              <ConfrontoAgenti agents={agenti} dailyByAgent={dailyByAgent} reportsByAgent={reportsByAgent} targets={targets} crmByAgent={crmByAgent}
                onSelect={(id) => { setAdminAgent(id); setAdminTab('dettaglio'); }} />
              <ConfrontoSegmenti counts={segmentCountsValue} />
              {adminAgent && <Button variant="outline" onClick={() => { setAdminAgent(null); setAdminTab('confronto'); }}>Torna al confronto</Button>}
            </TabsContent>
            <TabsContent value="livelli" className="space-y-4">
              <div className="max-w-sm space-y-1">
                <Label>Livello</Label>
                <Select value={adminLevel} onValueChange={setAdminLevel}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {LIVELLI.filter((l) => l.adminOnly || admin).map((l) => <SelectItem key={l.key} value={l.key}>{l.label}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
              {adminLevel === 'agenzia' && <FunnelPanel snapshot={globalSnapshot} events={events} isAdmin emptyCrm={!globalSnapshot.leadTotali && !globalSnapshot.potenzialiAttivi && !globalSnapshot.clientiGestione} />}
              {adminLevel === 'agenzia' && (
                <p className="text-xs text-muted-foreground">
                  Pagamenti attesi/incassati e tempi vendita→pagamento: dal go-live con `crm_pagamenti`.
                </p>
              )}
              {adminLevel === 'telemarketing' && (
                <Card>
                  <CardHeader><CardTitle className="text-base">Telemarketing (studio)</CardTitle><CardDescription>Lead di vendita attività e immobili, senza attribuzione agente.</CardDescription></CardHeader>
                  <CardContent className="space-y-1">
                    <p className="text-sm">
                      Lead nuovi settimana: <strong>{globalSnapshot.leadNuovi}</strong> · lead totali: <strong>{globalSnapshot.leadTotali}</strong>
                      {' '}· convertiti (snapshot): <strong>{globalSnapshot.leadAssegnati}</strong>
                      {' '}· tasso snapshot: <strong>{globalSnapshot.tassoConversione}%</strong>
                    </p>
                    <p className="text-sm">
                      Contatti nella settimana: <strong>{globalSnapshot.contattiTmk}</strong> (proxy: `data_ultimo_richiamo`)
                      {' '}· primi appuntamenti: <strong>{globalSnapshot.primiAppuntamentiProxy}</strong> (proxy: conversioni a potenziale;
                      {' '}dal go-live con `data_primo_appuntamento`).
                    </p>
                  </CardContent>
                </Card>
              )}
              {['agenzia', 'telemarketing'].includes(adminLevel) && (
                <LivekpiPanel title="KPI totali" snapshot={globalSnapshot} derived={derivedFor(null)} targets={targets} ambito={adminLevel} agentId={null} />
              )}
              {['agente', 'immobili', 'attivita'].includes(adminLevel) && (
                <div className="space-y-4">
                  <div className="max-w-sm space-y-1">
                    <Label>Agente</Label>
                    <Select value={adminAgent || agentIds[0] || NO_VALUE} onValueChange={(v) => setAdminAgent(v === NO_VALUE ? null : v)}>
                      <SelectTrigger><SelectValue placeholder="Seleziona agente" /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value={NO_VALUE}>Nessun agente</SelectItem>
                        {agenti.map((a) => <SelectItem key={a.id} value={a.id}>{a.name || a.email || 'Agente'}</SelectItem>)}
                      </SelectContent>
                    </Select>
                  </div>
                  {agentView && (
                    <LivekpiPanel title={`KPI ${LIVELLI.find((l) => l.key === adminLevel)?.label} — ${agentView.name}`}
                      snapshot={crmFor(agentView.id).snapshot} derived={derivedFor(agentView.id)} targets={targets} ambito={adminLevel} agentId={agentView.id} />
                  )}
                  {adminLevel === 'agente' && <p className="text-xs text-muted-foreground">Totale agente = Immobili + Attività + Non classificati ({globalSnapshot.nonClassificati}).</p>}
                </div>
              )}
            </TabsContent>
            <TabsContent value="dettaglio">
              <div className="mb-4 max-w-sm space-y-1">
                <Label>Agente</Label>
                <Select value={adminAgent || agentIds[0] || NO_VALUE} onValueChange={(v) => setAdminAgent(v === NO_VALUE ? null : v)}>
                  <SelectTrigger><SelectValue placeholder="Seleziona agente" /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value={NO_VALUE}>Nessun agente</SelectItem>
                    {agenti.map((a) => <SelectItem key={a.id} value={a.id}>{a.name || a.email || 'Agente'}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
              <AgentView
                agent={agentView} weekStart={weekStart} dailyRows={dailyByAgent[agentView?.id] || []}
                report={reportsByAgent[agentView?.id]} targets={targets} crm={crmFor(agentView?.id)}
                overrides={crmOverrides}
                localOnly={demoMode || Object.values(crmColumnsAvailable).some((v) => !v)}
                admin={admin} valutazioneBusy={valutazioneBusy} manualKeys={manualKeys} groups={agentViewGroups}
                onSaveDaily={async (id, row) => notify(await saveDaily(id, row), 'Giornata salvata.')}
                onSaveReport={async (id, data, stato) => notify(await saveReport(id, data, stato), stato === 'inviato' ? 'Report inviato.' : 'Bozza salvata.')}
                onSaveValutazione={async (id, v, commento) => {
                  setValutazioneBusy(true);
                  try { notify(await saveValutazione(id, v, commento), 'Valutazione salvata.'); }
                  finally { setValutazioneBusy(false); }
                }}
                onSaveCrm={async (table, id, fields) => notify(await saveCrmTracking(table, id, fields), 'Pratica aggiornata.')}
              />
            </TabsContent>
            <TabsContent value="gruppi">
              <GruppiAgentiTab
                agents={agenti}
                overrides={groupOverrides}
                sourceInDb={Boolean(crmColumnsAvailable.agents) && !demoMode}
                onSave={async (id, groups) => notify(await saveAgentGroups(id, groups), 'Gruppi salvati.')}
              />
            </TabsContent>
            <TabsContent value="obiettivi">
              <ObiettiviTab agents={agenti} targets={targets} demoMode={demoMode}
                onSave={async (agentId, values, ambito) => notify(await saveTargets(values, agentId, ambito), 'Obiettivi salvati.')} />
            </TabsContent>
          </Tabs>
        ) : (
          <AgentView
            agent={agentView} weekStart={weekStart} dailyRows={dailyByAgent[agentView?.id] || []}
            report={reportsByAgent[agentView?.id]} targets={targets} crm={crmFor(agentView?.id)}
            overrides={crmOverrides}
            localOnly={demoMode || Object.values(crmColumnsAvailable).some((v) => !v)}
            admin={false} valutazioneBusy={false} manualKeys={manualKeys} groups={agentViewGroups}
            onSaveDaily={async (id, row) => notify(await saveDaily(id, row), 'Giornata salvata.')}
            onSaveReport={async (id, data, stato) => notify(await saveReport(id, data, stato), stato === 'inviato' ? 'Report inviato.' : 'Bozza salvata.')}
            onSaveValutazione={async () => notify({ error: new Error('Non autorizzato') })}
            onSaveCrm={async (table, id, fields) => notify(await saveCrmTracking(table, id, fields), 'Pratica aggiornata.')}
          />
        )}

        <p className="text-xs text-muted-foreground">
          Dati di riferimento: settimana {formatDateIt(getWeekDays(weekStart)[0])} — {formatDateIt(getWeekDays(weekStart)[6])}.
          Formato date italiano (gg/mm/aaaa).
        </p>
      </div>
    </>
  );
};

export default PianoOrganizzazionePage;
