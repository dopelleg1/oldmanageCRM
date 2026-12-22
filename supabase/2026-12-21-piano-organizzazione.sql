-- ============================================================================
-- PIANO ORGANIZZAZIONE — DDL allineato ai brief funnel + livelli (2026-12-21)
-- ⚠️ DA ESEGUIRE SOLO DOPO APPROVAZIONE ESPLICITA DI DOMENICO. NON ESEGUITO.
-- ============================================================================
-- Script additivo. Nessuna policy anon, nessuna modifica a `stato` esistente,
-- nessuna scrittura su dati reali. Rollback:
-- `supabase/2026-12-21-piano-organizzazione-rollback.sql`.
-- I trigger automatici di evento sono in una sezione separata e COMMENTATA:
-- richiedono approvazione a parte.
-- ============================================================================

-- ---------------------------------------------------------------------------
-- 1) Tabelle del Piano: solo 7 contatori manuali, i derivati NON sono colonne
-- ---------------------------------------------------------------------------
create table if not exists public.agent_daily_activity (
  id uuid primary key default gen_random_uuid(),
  agente_id uuid not null references public.agents(id) on delete cascade,
  data date not null,
  contatti_proattivi integer not null default 0 check (contatti_proattivi >= 0),
  conversazioni_utili integer not null default 0 check (conversazioni_utili >= 0),
  appuntamenti_svolti integer not null default 0 check (appuntamenti_svolti >= 0),
  visite_effettuate integer not null default 0 check (visite_effettuate >= 0),
  annunci_pubblicati integer not null default 0 check (annunci_pubblicati >= 0),
  proposte_presentate integer not null default 0 check (proposte_presentate >= 0),
  follow_up_completati integer not null default 0 check (follow_up_completati >= 0),
  crm_aggiornato boolean not null default false,
  note text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint agent_daily_activity_agente_data_key unique (agente_id, data)
);

create index if not exists agent_daily_activity_data_idx on public.agent_daily_activity (data);

create table if not exists public.agent_weekly_reports (
  id uuid primary key default gen_random_uuid(),
  agente_id uuid not null references public.agents(id) on delete cascade,
  settimana date not null check (extract(isodow from settimana) = 1),
  collo_di_bottiglia text,
  lead_persi_motivo text,
  obiezione_frequente text,
  attivita_da_correggere text,
  supporto_necessario text,
  obiettivo_prioritario text,
  kpi_target_prossima_settimana text,
  stato text not null default 'bozza' check (stato in ('bozza', 'inviato', 'valutato')),
  valutazione integer check (valutazione between 1 and 5),
  commento_responsabile text,
  valutato_da uuid references public.agents(id),
  valutato_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint agent_weekly_reports_agente_settimana_key unique (agente_id, settimana)
);

create table if not exists public.kpi_targets (
  id uuid primary key default gen_random_uuid(),
  agente_id uuid references public.agents(id) on delete cascade,
  ambito text not null default 'agente'
    check (ambito in ('agente','immobili','attivita','telemarketing','agenzia')),
  kpi_key text not null,
  obiettivo integer not null check (obiettivo >= 0),
  descrizione text,
  updated_by uuid references public.agents(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Indici parziali: default (agente_id is null) e override per agente, entrambi per ambito.
create unique index if not exists kpi_targets_default_key
  on public.kpi_targets (ambito, kpi_key) where agente_id is null;
create unique index if not exists kpi_targets_agente_key
  on public.kpi_targets (agente_id, ambito, kpi_key) where agente_id is not null;

-- ---------------------------------------------------------------------------
-- 2) Colonne additive alle entità CRM esistenti (`stato` NON viene toccato)
-- ---------------------------------------------------------------------------
-- Gruppi agente: classificazione multi-valore e NON esclusiva.
-- Un agente può gestire entrambi i segmenti. Nessun valore di default:
-- se entrambi sono null l'agente resta "non classificato" e va assegnato da admin.
alter table public.agents add column if not exists gestisce_immobili boolean;
alter table public.agents add column if not exists gestisce_attivita_commerciali boolean;

-- Clienti in gestione: immobili e attività commerciali.
alter table public.properties add column if not exists fase_pratica text;
alter table public.properties add column if not exists prossima_azione text;
alter table public.properties add column if not exists scadenza_azione date;
alter table public.properties add column if not exists rischio_blocco text;
alter table public.properties add column if not exists updated_at timestamptz;
alter table public.properties add column if not exists origine_potenziale_tipo text;
alter table public.properties add column if not exists origine_potenziale_id uuid;
alter table public.properties add column if not exists data_acquisizione date;
alter table public.properties add column if not exists data_vendita date;

alter table public.commercial_activities add column if not exists fase_pratica text;
alter table public.commercial_activities add column if not exists prossima_azione text;
alter table public.commercial_activities add column if not exists scadenza_azione date;
alter table public.commercial_activities add column if not exists rischio_blocco text;
alter table public.commercial_activities add column if not exists updated_at timestamptz;
alter table public.commercial_activities add column if not exists origine_potenziale_tipo text;
alter table public.commercial_activities add column if not exists origine_potenziale_id uuid;
alter table public.commercial_activities add column if not exists data_acquisizione date;
alter table public.commercial_activities add column if not exists data_vendita date;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'properties_fase_pratica_check' and conrelid = 'public.properties'::regclass
  ) then
    alter table public.properties
      add constraint properties_fase_pratica_check
      check (fase_pratica is null or fase_pratica in (
        'Lead','Appuntamento','Valutazione','Mandato','Annuncio','Visite',
        'Proposta','Trattativa','Preliminare','Rogito','Chiusa','Persa'
      ));
  end if;
  if not exists (
    select 1 from pg_constraint
    where conname = 'commercial_activities_fase_pratica_check'
      and conrelid = 'public.commercial_activities'::regclass
  ) then
    alter table public.commercial_activities
      add constraint commercial_activities_fase_pratica_check
      check (fase_pratica is null or fase_pratica in (
        'Lead','Appuntamento','Valutazione','Mandato','Annuncio','Visite',
        'Proposta','Trattativa','Preliminare','Rogito','Chiusa','Persa'
      ));
  end if;
end $$;

-- Potenziali: prossima azione e origine lead telemarketing.
alter table public.potential_activities add column if not exists prossima_azione text;
alter table public.potential_activities add column if not exists scadenza_azione date;
alter table public.potential_activities add column if not exists rischio_blocco text;
alter table public.potential_activities add column if not exists updated_at timestamptz;
alter table public.potential_activities add column if not exists origine_telemarketing_id uuid;

alter table public.potential_tobacconists add column if not exists prossima_azione text;
alter table public.potential_tobacconists add column if not exists scadenza_azione date;
alter table public.potential_tobacconists add column if not exists rischio_blocco text;
alter table public.potential_tobacconists add column if not exists updated_at timestamptz;
alter table public.potential_tobacconists add column if not exists origine_telemarketing_id uuid;

-- Telemarketing: date del piano e collegamento alla conversione.
alter table public.telemarketing_contacts add column if not exists data_primo_contatto date;
alter table public.telemarketing_contacts add column if not exists data_primo_appuntamento timestamptz;
alter table public.telemarketing_contacts add column if not exists data_vendita date;
alter table public.telemarketing_contacts add column if not exists convertito_at timestamptz;
alter table public.telemarketing_contacts add column if not exists potenziale_tipo text;
alter table public.telemarketing_contacts add column if not exists potenziale_id uuid;

-- Appuntamenti: tipo/esito e collegamento opzionale al cliente.
alter table public.appointments add column if not exists tipo text;
alter table public.appointments add column if not exists esito text;
alter table public.appointments add column if not exists related_table text;
alter table public.appointments add column if not exists related_record_id uuid;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'appointments_tipo_check' and conrelid = 'public.appointments'::regclass
  ) then
    alter table public.appointments
      add constraint appointments_tipo_check
      check (tipo is null or tipo in ('appuntamento','visita','altro'));
  end if;
  if not exists (
    select 1 from pg_constraint
    where conname = 'appointments_esito_check' and conrelid = 'public.appointments'::regclass
  ) then
    alter table public.appointments
      add constraint appointments_esito_check
      check (esito is null or esito in ('svolto','annullato','no_show'));
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- 3) Eventi funnel (facoltativi: senza righe i tempi medi restano «dal go-live»)
-- ---------------------------------------------------------------------------
create table if not exists public.crm_funnel_events (
  id uuid primary key default gen_random_uuid(),
  evento_tipo text not null check (evento_tipo in (
    'lead_creato','lead_convertito_potenziale','potenziale_assegnato',
    'acquisizione_conto_vendita','vendita_conclusa','fase_cambiata','stato_cambiato',
    'primo_appuntamento','pagamento_incassato'
  )),
  entita_tipo text not null check (entita_tipo in (
    'telemarketing_contacts','potential_activities','potential_tobacconists',
    'commercial_activities','properties'
  )),
  entita_id uuid not null,
  agente_id uuid references public.agents(id),
  da_stato text,
  a_stato text,
  da_fase text,
  a_fase text,
  origine_entita_tipo text,
  origine_entita_id uuid,
  metadata jsonb not null default '{}'::jsonb,
  created_by uuid references public.agents(id),
  created_at timestamptz not null default now()
);

create index if not exists crm_funnel_events_tipo_created_idx
  on public.crm_funnel_events (evento_tipo, created_at);
create index if not exists crm_funnel_events_agente_created_idx
  on public.crm_funnel_events (agente_id, created_at);
create index if not exists crm_funnel_events_entita_idx
  on public.crm_funnel_events (entita_tipo, entita_id);

-- ---------------------------------------------------------------------------
-- 4) Pagamenti (KPI agenzia: attesi/incassati/in ritardo)
-- ---------------------------------------------------------------------------
create table if not exists public.crm_pagamenti (
  id uuid primary key default gen_random_uuid(),
  entita_tipo text not null check (entita_tipo in (
    'commercial_activities','properties','telemarketing_contacts'
  )),
  entita_id uuid not null,
  agente_id uuid references public.agents(id),
  created_by uuid references public.agents(id),
  tipo text not null default 'altro' check (tipo in ('acconto','saldo','provvigione','altro')),
  importo numeric(12,2) not null check (importo >= 0),
  data_scadenza date,
  data_pagamento date,
  stato text not null default 'atteso' check (stato in ('atteso','incassato','in_ritardo','annullato')),
  note text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists crm_pagamenti_agente_scadenza_idx
  on public.crm_pagamenti (agente_id, data_scadenza);
create index if not exists crm_pagamenti_entita_idx
  on public.crm_pagamenti (entita_tipo, entita_id);
create index if not exists crm_pagamenti_stato_scadenza_idx
  on public.crm_pagamenti (stato, data_scadenza);

-- ---------------------------------------------------------------------------
-- 5) Funzioni helper e trigger `updated_at`
-- ---------------------------------------------------------------------------
create or replace function public.piano_is_admin()
returns boolean
language sql
security definer
stable
set search_path = public
as $$
  select exists (
    select 1 from public.agents
    where id = auth.uid() and role in ('admin','super_admin')
  );
$$;

create or replace function public.piano_set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists piano_daily_updated_at on public.agent_daily_activity;
create trigger piano_daily_updated_at
  before update on public.agent_daily_activity
  for each row execute function public.piano_set_updated_at();

drop trigger if exists piano_reports_updated_at on public.agent_weekly_reports;
create trigger piano_reports_updated_at
  before update on public.agent_weekly_reports
  for each row execute function public.piano_set_updated_at();

drop trigger if exists piano_targets_updated_at on public.kpi_targets;
create trigger piano_targets_updated_at
  before update on public.kpi_targets
  for each row execute function public.piano_set_updated_at();

drop trigger if exists piano_properties_updated_at on public.properties;
create trigger piano_properties_updated_at
  before update on public.properties
  for each row execute function public.piano_set_updated_at();

drop trigger if exists piano_activities_updated_at on public.commercial_activities;
create trigger piano_activities_updated_at
  before update on public.commercial_activities
  for each row execute function public.piano_set_updated_at();

drop trigger if exists piano_pot_activities_updated_at on public.potential_activities;
create trigger piano_pot_activities_updated_at
  before update on public.potential_activities
  for each row execute function public.piano_set_updated_at();

drop trigger if exists piano_pot_tobacconists_updated_at on public.potential_tobacconists;
create trigger piano_pot_tobacconists_updated_at
  before update on public.potential_tobacconists
  for each row execute function public.piano_set_updated_at();

drop trigger if exists piano_pagamenti_updated_at on public.crm_pagamenti;
create trigger piano_pagamenti_updated_at
  before update on public.crm_pagamenti
  for each row execute function public.piano_set_updated_at();

-- Guardia: un non-admin non può modificare i campi di valutazione.
create or replace function public.piano_guard_valutazione()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.piano_is_admin() then
    if (new.valutazione is distinct from old.valutazione)
       or (new.commento_responsabile is distinct from old.commento_responsabile)
       or (new.valutato_da is distinct from old.valutato_da)
       or (new.valutato_at is distinct from old.valutato_at) then
      raise exception 'Solo admin/super_admin possono modificare la valutazione';
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists piano_reports_valutazione_guard on public.agent_weekly_reports;
create trigger piano_reports_valutazione_guard
  before update on public.agent_weekly_reports
  for each row execute function public.piano_guard_valutazione();

-- ---------------------------------------------------------------------------
-- 6) Seed dei 12 KPI: SOLO ambito 'agente'. Le descrizioni dichiarano la fonte.
--    Obiettivi telemarketing/segmento/agenzia: decisione aperta di Simone.
-- ---------------------------------------------------------------------------
insert into public.kpi_targets (agente_id, ambito, kpi_key, obiettivo, descrizione)
select null, 'agente', v.kpi_key, v.obiettivo, v.descrizione
from (values
  ('contatti_proattivi', 125, 'Manuale: chiamate, messaggi o visite avviati verso nuovi contatti.'),
  ('conversazioni_utili', 25, 'Manuale: conversazioni con esito concreto (informazioni, appuntamento o richiamo fissato).'),
  ('lead_qualificati', 15, 'Derivato CRM: lead telemarketing passati a Potenziali; proxy odierno potenziali creati in settimana con agente_id. Obiettivo Excel da ricalibrare con Simone.'),
  ('appuntamenti_fissati', 8, 'Derivato CRM: appointments con start_time in settimana (proxy); dal go-live anche data_primo_appuntamento telemarketing.'),
  ('appuntamenti_svolti', 6, 'Manuale finché appointments non ha esito: appuntamenti effettivamente tenuti.'),
  ('visite_effettuate', 5, 'Manuale finché appointments non ha tipo visita: visite a immobili/proprietà con potenziali acquirenti.'),
  ('mandati_acquisiti', 2, 'Derivato CRM: nuove commercial_activities + properties con agente_id in settimana (proxy finché non esiste data_acquisizione/eventi).'),
  ('annunci_pubblicati', 3, 'Manuale: annunci nuovi o aggiornati in modo sostanziale (foto, prezzo, descrizione).'),
  ('proposte_presentate', 2, 'Manuale finché non sarà derivato da fase pratica: proposte d’acquisto presentate al venditore.'),
  ('pratiche_avanzate', 2, 'Derivato CRM: cambi fase_pratica da crm_funnel_events. Finché eventi/colonne non esistono: 0 con nota «dal go-live», mai manuale.'),
  ('compromessi_firmati', 1, 'Derivato CRM: passaggio a Preliminare/Rogito/Chiusa o data_vendita nella settimana. Finché non esistono eventi/colonne: 0 con nota «dal go-live», mai manuale.'),
  ('follow_up_completati', 25, 'Manuale: richiami e follow-up completati (entro 24 ore per i contatti qualificati).')
) as v(kpi_key, obiettivo, descrizione)
where not exists (
  select 1 from public.kpi_targets t
  where t.agente_id is null and t.ambito = 'agente' and t.kpi_key = v.kpi_key
);

-- Default gruppo Immobili = Excel, ereditato dal seed agente.
-- Il gruppo Attività Commerciali NON riceve numeri inventati: obiettivi da definire con Simone.
insert into public.kpi_targets (agente_id, ambito, kpi_key, obiettivo, descrizione)
select null, 'immobili', t.kpi_key, t.obiettivo, t.descrizione
from public.kpi_targets t
where t.agente_id is null and t.ambito = 'agente'
  and not exists (
    select 1 from public.kpi_targets g
    where g.agente_id is null and g.ambito = 'immobili' and g.kpi_key = t.kpi_key
  );

-- ---------------------------------------------------------------------------
-- 7) RLS e policy (nessuna policy anon)
-- ---------------------------------------------------------------------------
alter table public.agent_daily_activity enable row level security;
alter table public.agent_weekly_reports enable row level security;
alter table public.kpi_targets enable row level security;
alter table public.crm_funnel_events enable row level security;
alter table public.crm_pagamenti enable row level security;

drop policy if exists "piano_daily_select" on public.agent_daily_activity;
create policy "piano_daily_select" on public.agent_daily_activity
  for select to authenticated
  using (agente_id = auth.uid() or public.piano_is_admin());

drop policy if exists "piano_daily_insert" on public.agent_daily_activity;
create policy "piano_daily_insert" on public.agent_daily_activity
  for insert to authenticated
  with check (agente_id = auth.uid() or public.piano_is_admin());

drop policy if exists "piano_daily_update" on public.agent_daily_activity;
create policy "piano_daily_update" on public.agent_daily_activity
  for update to authenticated
  using (agente_id = auth.uid() or public.piano_is_admin())
  with check (agente_id = auth.uid() or public.piano_is_admin());

drop policy if exists "piano_daily_delete" on public.agent_daily_activity;
create policy "piano_daily_delete" on public.agent_daily_activity
  for delete to authenticated
  using (agente_id = auth.uid() or public.piano_is_admin());

drop policy if exists "piano_reports_select" on public.agent_weekly_reports;
create policy "piano_reports_select" on public.agent_weekly_reports
  for select to authenticated
  using (agente_id = auth.uid() or public.piano_is_admin());

drop policy if exists "piano_reports_insert" on public.agent_weekly_reports;
create policy "piano_reports_insert" on public.agent_weekly_reports
  for insert to authenticated
  with check (agente_id = auth.uid() or public.piano_is_admin());

drop policy if exists "piano_reports_update" on public.agent_weekly_reports;
create policy "piano_reports_update" on public.agent_weekly_reports
  for update to authenticated
  using (agente_id = auth.uid() or public.piano_is_admin())
  with check (agente_id = auth.uid() or public.piano_is_admin());

drop policy if exists "piano_reports_delete" on public.agent_weekly_reports;
create policy "piano_reports_delete" on public.agent_weekly_reports
  for delete to authenticated
  using (public.piano_is_admin());

drop policy if exists "piano_targets_select" on public.kpi_targets;
create policy "piano_targets_select" on public.kpi_targets
  for select to authenticated
  using (agente_id is null or agente_id = auth.uid() or public.piano_is_admin());

drop policy if exists "piano_targets_insert" on public.kpi_targets;
create policy "piano_targets_insert" on public.kpi_targets
  for insert to authenticated
  with check (public.piano_is_admin());

drop policy if exists "piano_targets_update" on public.kpi_targets;
create policy "piano_targets_update" on public.kpi_targets
  for update to authenticated
  using (public.piano_is_admin())
  with check (public.piano_is_admin());

drop policy if exists "piano_targets_delete" on public.kpi_targets;
create policy "piano_targets_delete" on public.kpi_targets
  for delete to authenticated
  using (public.piano_is_admin());

-- Eventi: righe studio (agente_id null) leggibili solo da admin.
drop policy if exists "piano_events_select" on public.crm_funnel_events;
create policy "piano_events_select" on public.crm_funnel_events
  for select to authenticated
  using (agente_id = auth.uid() or public.piano_is_admin());

-- created_by è valorizzato dall'utente; il trigger security definer inserisce con il proprio contesto.
drop policy if exists "piano_events_insert" on public.crm_funnel_events;
create policy "piano_events_insert" on public.crm_funnel_events
  for insert to authenticated
  with check (created_by = auth.uid() or public.piano_is_admin());

drop policy if exists "piano_events_update" on public.crm_funnel_events;
create policy "piano_events_update" on public.crm_funnel_events
  for update to authenticated
  using (public.piano_is_admin())
  with check (public.piano_is_admin());

drop policy if exists "piano_events_delete" on public.crm_funnel_events;
create policy "piano_events_delete" on public.crm_funnel_events
  for delete to authenticated
  using (public.piano_is_admin());

drop policy if exists "piano_pagamenti_select" on public.crm_pagamenti;
create policy "piano_pagamenti_select" on public.crm_pagamenti
  for select to authenticated
  using (agente_id = auth.uid() or public.piano_is_admin());

drop policy if exists "piano_pagamenti_insert" on public.crm_pagamenti;
create policy "piano_pagamenti_insert" on public.crm_pagamenti
  for insert to authenticated
  with check (created_by = auth.uid() or public.piano_is_admin());

drop policy if exists "piano_pagamenti_update" on public.crm_pagamenti;
create policy "piano_pagamenti_update" on public.crm_pagamenti
  for update to authenticated
  using (agente_id = auth.uid() or public.piano_is_admin())
  with check (agente_id = auth.uid() or public.piano_is_admin());

drop policy if exists "piano_pagamenti_delete" on public.crm_pagamenti;
create policy "piano_pagamenti_delete" on public.crm_pagamenti
  for delete to authenticated
  using (public.piano_is_admin());

-- ---------------------------------------------------------------------------
-- 8) Realtime (solo se non già presente nella publication)
-- ---------------------------------------------------------------------------
do $$
declare
  t text;
begin
  foreach t in array array[
    'agent_daily_activity','agent_weekly_reports','kpi_targets','crm_funnel_events'
  ] loop
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t
    ) then
      execute format('alter publication supabase_realtime add table public.%I', t);
    end if;
  end loop;
end $$;

-- ===========================================================================
-- 9) TRIGGER AUTOMATICI DI EVENTO — SEZIONE COMMENTATA, approvazione a parte.
-- ===========================================================================
-- Scelta: NON bloccare mai le operazioni del CRM. La funzione di logging usa un
-- exception handler: se il logging fallisce l'operazione principale prosegue.
-- Gli eventi sono quindi affidabili «best effort»; per tempi medi esatti
-- l'app richiede metadata.da_data sugli eventi.
--
-- create or replace function public.piano_log_funnel_event()
-- returns trigger
-- language plpgsql
-- security definer
-- set search_path = public
-- as $$
-- declare
--   v_evento text;
--   v_entita_tipo text;
--   v_entita_id uuid;
--   v_agente_id uuid;
--   v_da_stato text;
--   v_a_stato text;
--   v_da_fase text;
--   v_a_fase text;
--   v_origine_tipo text;
--   v_origine_id uuid;
--   v_metadata jsonb := '{}'::jsonb;
-- begin
--   v_entita_tipo := tg_table_name;
--   v_entita_id := new.id;
--   v_agente_id := new.agente_id;
--   v_a_stato := new.stato;
--   v_a_fase := new.fase_pratica;
--
--   if tg_table_name = 'telemarketing_contacts' then
--     if tg_op = 'INSERT' then
--       v_evento := 'lead_creato';
--     elsif tg_op = 'UPDATE'
--       and new.stato is distinct from old.stato
--       and new.stato ~* '(assegnat|convertit)' then
--       v_evento := 'lead_convertito_potenziale';
--       v_da_stato := old.stato;
--       if new.convertito_at is null then
--         new.convertito_at := now();
--       end if;
--     elsif tg_op = 'UPDATE'
--       and new.data_primo_appuntamento is not null
--       and new.data_primo_appuntamento is distinct from old.data_primo_appuntamento then
--       v_evento := 'primo_appuntamento';
--       v_metadata := jsonb_build_object('da_data', old.data_primo_appuntamento);
--     end if;
--   elsif tg_table_name in ('potential_activities','potential_tobacconists') then
--     if tg_op = 'INSERT' then
--       v_evento := 'potenziale_assegnato';
--       v_origine_tipo := 'telemarketing_contacts';
--       v_origine_id := new.origine_telemarketing_id;
--     end if;
--   elsif tg_table_name in ('commercial_activities','properties') then
--     if tg_op = 'INSERT' then
--       v_evento := 'acquisizione_conto_vendita';
--       v_origine_tipo := new.origine_potenziale_tipo;
--       v_origine_id := new.origine_potenziale_id;
--       if new.data_acquisizione is null then
--         new.data_acquisizione := current_date;
--       end if;
--     else
--       if new.stato is distinct from old.stato then
--         v_da_stato := old.stato;
--         if new.stato ~* '(vendut|chius|rogit|conclus)' then
--           v_evento := 'vendita_conclusa';
--           if new.data_vendita is null then
--             new.data_vendita := current_date;
--           end if;
--         else
--           v_evento := 'stato_cambiato';
--         end if;
--       end if;
--       if new.fase_pratica is distinct from old.fase_pratica then
--         v_evento := 'fase_cambiata';
--         v_da_fase := old.fase_pratica;
--         v_metadata := jsonb_build_object('da_data', old.updated_at);
--       end if;
--     end if;
--   elsif tg_table_name = 'crm_pagamenti' then
--     if tg_op = 'INSERT' and new.stato = 'incassato' then
--       v_evento := 'pagamento_incassato';
--     elsif tg_op = 'UPDATE' and new.stato = 'incassato'
--       and new.stato is distinct from old.stato then
--       v_evento := 'pagamento_incassato';
--       v_metadata := jsonb_build_object('da_data', new.data_scadenza, 'importo', new.importo);
--     end if;
--   end if;
--
--   if v_evento is not null then
--     insert into public.crm_funnel_events (
--       evento_tipo, entita_tipo, entita_id, agente_id, da_stato, a_stato,
--       da_fase, a_fase, origine_entita_tipo, origine_entita_id, metadata, created_by
--     ) values (
--       v_evento, v_entita_tipo, v_entita_id, v_agente_id, v_da_stato, v_a_stato,
--       v_da_fase, v_a_fase, v_origine_tipo, v_origine_id, v_metadata, coalesce(v_agente_id, auth.uid())
--     );
--   end if;
--   return new;
-- exception when others then
--   -- Logging best effort: non bloccare mai l'operazione principale del CRM.
--   return new;
-- end;
-- $$;
--
-- drop trigger if exists piano_events_telemarketing on public.telemarketing_contacts;
-- create trigger piano_events_telemarketing
--   before insert or update on public.telemarketing_contacts
--   for each row execute function public.piano_log_funnel_event();
--
-- drop trigger if exists piano_events_potential_activities on public.potential_activities;
-- create trigger piano_events_potential_activities
--   after insert on public.potential_activities
--   for each row execute function public.piano_log_funnel_event();
--
-- drop trigger if exists piano_events_potential_tobacconists on public.potential_tobacconists;
-- create trigger piano_events_potential_tobacconists
--   after insert on public.potential_tobacconists
--   for each row execute function public.piano_log_funnel_event();
--
-- drop trigger if exists piano_events_commercial_activities on public.commercial_activities;
-- create trigger piano_events_commercial_activities
--   before insert or update onpublic.commercial_activities
--   for each row execute function public.piano_log_funnel_event();
--
-- drop trigger if exists piano_events_properties on public.properties;
-- create trigger piano_events_properties
--   before insert or update onpublic.properties
--   for each row execute function public.piano_log_funnel_event();
--
-- drop trigger if exists piano_events_pagamenti on public.crm_pagamenti;
-- create trigger piano_events_pagamenti
--   before insert or update onpublic.crm_pagamenti
--   for each row execute function public.piano_log_funnel_event();
