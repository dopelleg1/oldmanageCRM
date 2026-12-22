-- ============================================================================
-- ROLLBACK — Piano Organizzazione allineato ai brief funnel + livelli (2026-12-21)
-- ⚠️ DA ESEGUIRE SOLO DOPO APPROVAZIONE ESPLICITA DI DOMENICO. NON ESEGUITO.
-- Rimuove tutto ciò che crea `2026-12-21-piano-organizzazione.sql`.
-- Attenzione: se una colonna `updated_at` esisteva già prima dello script,
-- ricrearla dopo il rollback (il comando add column if not exists non la crea).
-- ============================================================================

-- 1) Realtime: rimuove le tabelle dalla publication solo se presenti.
do $$
declare
  t text;
begin
  foreach t in array array[
    'agent_daily_activity','agent_weekly_reports','kpi_targets','crm_funnel_events'
  ] loop
    if exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t
    ) then
      execute format('alter publication supabase_realtime drop table public.%I', t);
    end if;
  end loop;
end $$;

-- 2) Policy
drop policy if exists "piano_daily_select" on public.agent_daily_activity;
drop policy if exists "piano_daily_insert" on public.agent_daily_activity;
drop policy if exists "piano_daily_update" on public.agent_daily_activity;
drop policy if exists "piano_daily_delete" on public.agent_daily_activity;
drop policy if exists "piano_reports_select" on public.agent_weekly_reports;
drop policy if exists "piano_reports_insert" on public.agent_weekly_reports;
drop policy if exists "piano_reports_update" on public.agent_weekly_reports;
drop policy if exists "piano_reports_delete" on public.agent_weekly_reports;
drop policy if exists "piano_targets_select" on public.kpi_targets;
drop policy if exists "piano_targets_insert" on public.kpi_targets;
drop policy if exists "piano_targets_update" on public.kpi_targets;
drop policy if exists "piano_targets_delete" on public.kpi_targets;
drop policy if exists "piano_events_select" on public.crm_funnel_events;
drop policy if exists "piano_events_insert" on public.crm_funnel_events;
drop policy if exists "piano_events_update" on public.crm_funnel_events;
drop policy if exists "piano_events_delete" on public.crm_funnel_events;
drop policy if exists "piano_pagamenti_select" on public.crm_pagamenti;
drop policy if exists "piano_pagamenti_insert" on public.crm_pagamenti;
drop policy if exists "piano_pagamenti_update" on public.crm_pagamenti;
drop policy if exists "piano_pagamenti_delete" on public.crm_pagamenti;

-- 3) Trigger (compresi quelli evento, se la sezione commentata è stata attivata)
drop trigger if exists piano_daily_updated_at on public.agent_daily_activity;
drop trigger if exists piano_reports_updated_at on public.agent_weekly_reports;
drop trigger if exists piano_targets_updated_at on public.kpi_targets;
drop trigger if exists piano_reports_valutazione_guard on public.agent_weekly_reports;
drop trigger if exists piano_properties_updated_at on public.properties;
drop trigger if exists piano_activities_updated_at on public.commercial_activities;
drop trigger if exists piano_pot_activities_updated_at on public.potential_activities;
drop trigger if exists piano_pot_tobacconists_updated_at on public.potential_tobacconists;
drop trigger if exists piano_pagamenti_updated_at on public.crm_pagamenti;
drop trigger if exists piano_events_telemarketing on public.telemarketing_contacts;
drop trigger if exists piano_events_potential_activities on public.potential_activities;
drop trigger if exists piano_events_potential_tobacconists on public.potential_tobacconists;
drop trigger if exists piano_events_commercial_activities on public.commercial_activities;
drop trigger if exists piano_events_properties on public.properties;
drop trigger if exists piano_events_pagamenti on public.crm_pagamenti;

-- 4) Funzioni
drop function if exists public.piano_guard_valutazione();
drop function if exists public.piano_log_funnel_event();
drop function if exists public.piano_set_updated_at();
drop function if exists public.piano_is_admin();

-- 5) Tabelle nuove
drop table if exists public.crm_pagamenti;
drop table if exists public.crm_funnel_events;
drop table if exists public.agent_daily_activity;
drop table if exists public.agent_weekly_reports;
drop table if exists public.kpi_targets;

-- 6) Constraint e colonne aggiunte (la colonna `stato` non viene toccata)
alter table public.agents drop column if exists gestisce_immobili;
alter table public.agents drop column if exists gestisce_attivita_commerciali;

alter table public.properties drop constraint if exists properties_fase_pratica_check;
alter table public.commercial_activities drop constraint if exists commercial_activities_fase_pratica_check;
alter table public.appointments drop constraint if exists appointments_tipo_check;
alter table public.appointments drop constraint if exists appointments_esito_check;

alter table public.properties drop column if exists fase_pratica;
alter table public.properties drop column if exists prossima_azione;
alter table public.properties drop column if exists scadenza_azione;
alter table public.properties drop column if exists rischio_blocco;
alter table public.properties drop column if exists updated_at;
alter table public.properties drop column if exists origine_potenziale_tipo;
alter table public.properties drop column if exists origine_potenziale_id;
alter table public.properties drop column if exists data_acquisizione;
alter table public.properties drop column if exists data_vendita;

alter table public.commercial_activities drop column if exists fase_pratica;
alter table public.commercial_activities drop column if exists prossima_azione;
alter table public.commercial_activities drop column if exists scadenza_azione;
alter table public.commercial_activities drop column if exists rischio_blocco;
alter table public.commercial_activities drop column if exists updated_at;
alter table public.commercial_activities drop column if exists origine_potenziale_tipo;
alter table public.commercial_activities drop column if exists origine_potenziale_id;
alter table public.commercial_activities drop column if exists data_acquisizione;
alter table public.commercial_activities drop column if exists data_vendita;

alter table public.potential_activities drop column if exists prossima_azione;
alter table public.potential_activities drop column if exists scadenza_azione;
alter table public.potential_activities drop column if exists rischio_blocco;
alter table public.potential_activities drop column if exists updated_at;
alter table public.potential_activities drop column if exists origine_telemarketing_id;

alter table public.potential_tobacconists drop column if exists prossima_azione;
alter table public.potential_tobacconists drop column if exists scadenza_azione;
alter table public.potential_tobacconists drop column if exists rischio_blocco;
alter table public.potential_tobacconists drop column if exists updated_at;
alter table public.potential_tobacconists drop column if exists origine_telemarketing_id;

alter table public.telemarketing_contacts drop column if exists data_primo_contatto;
alter table public.telemarketing_contacts drop column if exists data_primo_appuntamento;
alter table public.telemarketing_contacts drop column if exists data_vendita;
alter table public.telemarketing_contacts drop column if exists convertito_at;
alter table public.telemarketing_contacts drop column if exists potenziale_tipo;
alter table public.telemarketing_contacts drop column if exists potenziale_id;

alter table public.appointments drop column if exists tipo;
alter table public.appointments drop column if exists esito;
alter table public.appointments drop column if exists related_table;
alter table public.appointments drop column if exists related_record_id;
