-- Verifica post-esecuzione Piano Organizzazione (sola lettura)
select table_name from information_schema.tables
where table_schema = 'public'
  and table_name in ('agent_daily_activity','agent_weekly_reports','kpi_targets','crm_funnel_events','crm_pagamenti')
order by table_name;

select table_name, column_name from information_schema.columns
where table_schema = 'public' and (
  (table_name = 'agents' and column_name in ('gestisce_immobili','gestisce_attivita_commerciali'))
  or (table_name in ('properties','commercial_activities') and column_name in ('fase_pratica','prossima_azione','scadenza_azione','rischio_blocco','data_acquisizione','data_vendita'))
  or (table_name = 'telemarketing_contacts' and column_name in ('data_primo_contatto','data_primo_appuntamento','data_vendita','convertito_at'))
  or (table_name = 'appointments' and column_name in ('tipo','esito'))
)
order by table_name, column_name;

select tablename, policyname, cmd, roles from pg_policies
where schemaname = 'public' and policyname like 'piano_%'
order by tablename, policyname;

select event_object_table, trigger_name, event_manipulation, action_timing
from information_schema.triggers
where trigger_schema = 'public' and trigger_name like 'piano_%'
order by event_object_table, trigger_name;

select ambito, count(*) as obiettivi from public.kpi_targets
where agente_id is null group by ambito order by ambito;

select
  (select count(*) from public.agents) as agents,
  (select count(*) from public.properties) as properties,
  (select count(*) from public.commercial_activities) as commercial_activities,
  (select count(*) from public.potential_activities) as potential_activities,
  (select count(*) from public.potential_tobacconists) as potential_tobacconists,
  (select count(*) from public.telemarketing_contacts) as telemarketing_contacts,
  (select count(*) from public.appointments) as appointments;
