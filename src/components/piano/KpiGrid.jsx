import React, { useMemo } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { KPI_LIST, percentage, progressTone, sumWeek, targetFor } from '@/lib/pianoOrganizzazione';

export const FonteBadge = ({ fonte }) => (
  <Badge variant={fonte === 'Manuale' ? 'secondary' : 'default'} className="text-[9px] px-1.5 py-0">
    {fonte}
  </Badge>
);

// Griglia KPI condivisa tra Piano Organizzazione e Dashboard: una sola fonte per valori e obiettivi.
const KpiGrid = ({ dailyRows = [], derived = {}, targets, agentId, ambito = 'agente', withChart = true }) => {
  const values = useMemo(() => Object.fromEntries(KPI_LIST.map((kpi) => [
    kpi.key,
    kpi.fonte === 'Manuale' ? sumWeek(dailyRows, kpi.key) : (derived[kpi.key] || 0),
  ])), [dailyRows, derived]);

  const chartData = useMemo(() => KPI_LIST.map((kpi) => ({
    nome: kpi.label.length > 18 ? `${kpi.label.slice(0, 17)}…` : kpi.label,
    percentuale: percentage(values[kpi.key], targetFor(targets, agentId, kpi.key, ambito).obiettivo),
  })), [values, targets, agentId, ambito]);

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3">
        {KPI_LIST.map((kpi) => {
          const target = targetFor(targets, agentId, kpi.key, ambito);
          const value = values[kpi.key];
          const percent = percentage(value, target.obiettivo);
          const tone = progressTone(percent);
          return (
            <Card key={kpi.key} className="overflow-hidden">
              <CardHeader className="pb-2 pt-4">
                <div className="flex items-start justify-between gap-1">
                  <CardTitle className="text-sm font-medium">{kpi.label}</CardTitle>
                  <FonteBadge fonte={kpi.fonte} />
                </div>
                <p className="text-[11px] leading-snug text-muted-foreground min-h-[28px]">
                  {target.descrizione || kpi.description}
                </p>
              </CardHeader>
              <CardContent className="pb-4">
                <div className="flex items-baseline justify-between gap-2">
                  <span className={`text-xl font-bold ${tone.text}`}>{value}</span>
                  <span className="text-xs text-muted-foreground">/ {target.obiettivo}</span>
                  <span className={`text-sm font-semibold ${tone.text}`}>{percent}%</span>
                </div>
                <div className="mt-2 h-2 w-full rounded-full bg-secondary overflow-hidden">
                  <div className={`h-full ${tone.bar}`} style={{ width: `${Math.min(100, percent)}%` }} />
                </div>
              </CardContent>
            </Card>
          );
        })}
      </div>
      {withChart && (
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm">Andamento KPI (%)</CardTitle>
          </CardHeader>
          <CardContent className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chartData} margin={{ top: 8, right: 8, left: -20, bottom: 60 }}>
                <CartesianGrid strokeDasharray="3 3" opacity={0.3} />
                <XAxis dataKey="nome" angle={-45} textAnchor="end" interval={0} height={70} tick={{ fontSize: 10 }} />
                <YAxis domain={[0, 150]} tick={{ fontSize: 10 }} />
                <Tooltip formatter={(v) => [`${v}%`, 'Raggiungimento']} />
                <Bar dataKey="percentuale" fill="#2563eb" radius={[3, 3, 0, 0]} name="Raggiungimento" />
              </BarChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>
      )}
    </div>
  );
};

export default KpiGrid;
