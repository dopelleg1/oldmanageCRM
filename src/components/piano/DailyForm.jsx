import React, { useEffect, useMemo, useState } from 'react';
import { format } from 'date-fns';
import it from 'date-fns/locale/it';
import { Save } from 'lucide-react';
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
import { Textarea } from '@/components/ui/textarea';
import { emptyDaily, getWeekDays, KPI_LIST } from '@/lib/pianoOrganizzazione';

const todayIso = format(new Date(), 'yyyy-MM-dd');

// Form rapido condiviso: la logica di salvataggio resta nell'hook usePianoOrganizzazione
// (demo localStorage oppure upsert su Supabase quando le tabelle esistono).
const DailyForm = ({
  weekStart, dailyRows, onSave, manualKeys,
  title = 'Giornata rapida — 7 contatori manuali',
  description = 'Solo i KPI che il CRM non registra; i derivati si calcolano dai dati CRM.',
}) => {
  const days = useMemo(() => getWeekDays(weekStart), [weekStart]);
  const defaultDay = days.includes(todayIso) ? todayIso : days[0];
  const [selectedDate, setSelectedDate] = useState(defaultDay);
  const [draft, setDraft] = useState(() => emptyDaily(defaultDay));
  const [saving, setSaving] = useState(false);

  useEffect(() => setSelectedDate(defaultDay), [defaultDay]);

  useEffect(() => {
    const stored = dailyRows.find((row) => row?.data === selectedDate) || emptyDaily(selectedDate);
    setDraft({
      ...stored,
      ...Object.fromEntries(manualKeys.map((key) => [key, Number(stored[key]) || 0])),
    });
  }, [selectedDate, dailyRows, manualKeys]);

  const handleSubmit = async () => {
    setSaving(true);
    try { await onSave({ ...draft, data: selectedDate }); }
    finally { setSaving(false); }
  };

  return (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle className="text-base">{title}</CardTitle>
        <CardDescription>{description}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="space-y-1 max-w-xs">
          <Label htmlFor="piano-giorno">Giorno</Label>
          <Select value={selectedDate} onValueChange={setSelectedDate}>
            <SelectTrigger id="piano-giorno"><SelectValue /></SelectTrigger>
            <SelectContent>
              {days.map((date, index) => (
                <SelectItem key={date} value={date}>
                  {format(new Date(`${date}T12:00:00`), 'EEEE d MMMM', { locale: it })}
                  {date === todayIso ? ' (oggi)' : ''}
                  {index === 4 ? ' · entro venerdì 17:00' : ''}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3">
          {manualKeys.map((key) => {
            const kpi = KPI_LIST.find((k) => k.key === key);
            return (
              <div key={key} className="space-y-1">
                <Label htmlFor={`kpi-${key}`} className="text-xs">{kpi?.label || key}</Label>
                <Input
                  id={`kpi-${key}`}
                  type="number"
                  min="0"
                  value={draft[key] ?? 0}
                  onChange={(e) => setDraft((prev) => ({ ...prev, [key]: Math.max(0, Number(e.target.value) || 0) }))}
                  className="h-9"
                />
              </div>
            );
          })}
        </div>
        <div className="flex items-center space-x-2">
          <Checkbox
            id="piano-crm"
            checked={Boolean(draft.crm_aggiornato)}
            onCheckedChange={(checked) => setDraft((prev) => ({ ...prev, crm_aggiornato: checked === true }))}
          />
          <Label htmlFor="piano-crm">CRM aggiornato</Label>
        </div>
        <div className="space-y-1">
          <Label htmlFor="piano-note">Note / ostacoli</Label>
          <Textarea id="piano-note" rows={2} value={draft.note || ''}
            onChange={(e) => setDraft((prev) => ({ ...prev, note: e.target.value }))}
            placeholder="Note brevi sulla giornata" />
        </div>
        <Button onClick={handleSubmit} disabled={saving}>
          <Save className="mr-2 h-4 w-4" /> {saving ? 'Salvataggio…' : 'Salva giornata'}
        </Button>
      </CardContent>
    </Card>
  );
};

export default DailyForm;
