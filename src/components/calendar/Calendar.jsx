import React, { useMemo, useState } from 'react';
import { Calendar as BigCalendar, dateFnsLocalizer } from 'react-big-calendar';
import { format, parse, startOfWeek, getDay } from 'date-fns';
import it from 'date-fns/locale/it';
import 'react-big-calendar/lib/css/react-big-calendar.css';
import { useData } from '@/contexts/DataContext';
import { useAuth } from '@/contexts/SupabaseAuthContext';
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";

const locales = {
  'it': it,
};

const localizer = dateFnsLocalizer({
  format,
  parse,
  startOfWeek: (date) => startOfWeek(date, { weekStartsOn: 1 }),
  getDay,
  locales,
});

const fullName = (...parts) => parts.filter((p) => typeof p === 'string' && p.trim()).join(' ').trim();

const getClientLabel = (record, recordType, agentName) => {
  if (!record) return agentName ? `Cliente di ${agentName}` : 'Cliente';

  let name = '';
  if (recordType === 'Immobile' || recordType === 'Attività Commerciale') {
    name = fullName(record.nome_proprietario, record.cognome_proprietario);
  } else if (recordType === 'Potenziale Tabaccheria' || recordType === 'Potenziale Acquirente/Venditore') {
    name = fullName(record.nome, record.cognome);
  } else if (recordType === 'Telemarketing') {
    name = record.nome_azienda || fullName(record.nome, record.cognome);
  }

  const fallbacks = [
    name,
    record.codice,
    record.numero_rivendita ? `Riv. ${record.numero_rivendita}` : '',
    record.citta,
    record.title,
    agentName ? `Cliente di ${agentName}` : '',
    'Cliente',
  ];

  const found = fallbacks.find((v) => typeof v === 'string' && v.trim().length > 0);
  return (found || 'Cliente').trim();
};

const CustomCalendar = ({ onEventClick, searchTerm = '' }) => {
  const { 
    activities, 
    properties, 
    potentialTobacconists, 
    potentialActivities, 
    telemarketing, 
    appointments, 
    agents 
  } = useData();
  const { user, userRole } = useAuth();
  const [view, setView] = useState('agenti');

  const showClientLabel = !['admin', 'super_admin'].includes(userRole);

  const agentMap = useMemo(() => {
    return agents.reduce((acc, agent) => {
      acc[agent.id] = agent;
      return acc;
    }, {});
  }, [agents]);

  const events = useMemo(() => {
    let allEvents = [];
    const getRole = (id) => agentMap[id]?.role;
    const eventLabel = (tag, record, recordType, agentName) => {
      const subject = showClientLabel ? getClientLabel(record, recordType, agentName) : (agentName || 'N/A');
      return `${tag}: ${subject}`;
    };

    // Lookup per risolvere il cliente collegato agli appuntamenti (dati già in memoria)
    const recordLookup = new Map();
    const indexRecord = (record, tableName, recordType) => {
      if (!record?.id) return;
      // related_table puo contenere nome tabella o etichetta tipo: indicizza entrambi
      recordLookup.set(`${tableName}:${record.id}`, { record, recordType });
      recordLookup.set(`${recordType}:${record.id}`, { record, recordType });
    };
    properties.forEach((r) => indexRecord(r, 'properties', 'Immobile'));
    activities.forEach((r) => indexRecord(r, 'commercial_activities', 'Attività Commerciale'));
    potentialTobacconists.forEach((r) => indexRecord(r, 'potential_tobacconists', 'Potenziale Tabaccheria'));
    potentialActivities.forEach((r) => indexRecord(r, 'potential_activities', 'Potenziale Acquirente/Venditore'));
    telemarketing.forEach((r) => indexRecord(r, 'telemarketing_contacts', 'Telemarketing'));

    // IMMOBILI
    properties.forEach(prop => {
      const agent = agentMap[prop.agente_id];
      const resource = { ...prop, recordType: 'Immobile' };
      if (prop.scadenza_mandato) {
        allEvents.push({
          title: eventLabel('Scad. Mandato', prop, 'Immobile', agent?.name),
          start: new Date(prop.scadenza_mandato),
          end: new Date(prop.scadenza_mandato),
          allDay: true,
          resource,
          color: '#f6ad55',
          agente_id: prop.agente_id,
          role: getRole(prop.agente_id)
        });
      }
      if (prop.data_richiamo) {
        allEvents.push({
          title: eventLabel('Richiamo Immobile', prop, 'Immobile', agent?.name),
          start: new Date(prop.data_richiamo),
          end: new Date(prop.data_richiamo),
          allDay: true,
          resource,
          color: '#48bb78',
          agente_id: prop.agente_id,
          role: getRole(prop.agente_id)
        });
      }
    });

    // ATTIVITA COMMERCIALI
    activities.forEach(activity => {
      const agent = agentMap[activity.agente_id];
      const resource = { ...activity, recordType: 'Attività Commerciale' };
      if (activity.scadenza_mandato) {
        allEvents.push({
          title: eventLabel('Scad. Mandato', activity, 'Attività Commerciale', agent?.name),
          start: new Date(activity.scadenza_mandato),
          end: new Date(activity.scadenza_mandato),
          allDay: true,
          resource,
          color: '#f6ad55',
          agente_id: activity.agente_id,
          role: getRole(activity.agente_id)
        });
      }
      if (activity.data_richiamo) {
        allEvents.push({
          title: eventLabel('Richiamo Attività', activity, 'Attività Commerciale', agent?.name),
          start: new Date(activity.data_richiamo),
          end: new Date(activity.data_richiamo),
          allDay: true,
          resource,
          color: '#48bb78',
          agente_id: activity.agente_id,
          role: getRole(activity.agente_id)
        });
      }
    });

    // POTENZIALI TABACCHERIE
    potentialTobacconists.forEach(pt => {
      const agent = agentMap[pt.agente_id];
      const resource = { ...pt, recordType: 'Potenziale Tabaccheria' };
      if (pt.data_presa_in_carico) {
        allEvents.push({
          title: eventLabel('Presa Carico', pt, 'Potenziale Tabaccheria', agent?.name),
          start: new Date(pt.data_presa_in_carico),
          end: new Date(pt.data_presa_in_carico),
          allDay: true,
          resource,
          color: '#4299e1',
          agente_id: pt.agente_id,
          role: getRole(pt.agente_id)
        });
      }
      if (pt.data_ultimo_richiamo) {
        allEvents.push({
          title: eventLabel('Richiamo Tabaccheria', pt, 'Potenziale Tabaccheria', agent?.name),
          start: new Date(pt.data_ultimo_richiamo),
          end: new Date(pt.data_ultimo_richiamo),
          allDay: true,
          resource,
          color: '#48bb78',
          agente_id: pt.agente_id,
          role: getRole(pt.agente_id)
        });
      }
    });

    // POTENZIALI ATTIVITA
    potentialActivities.forEach(pa => {
      const agent = agentMap[pa.agente_id];
      // CRITICAL FIX: Ensure recordType matches what RecordDetailModal expects ('Potenziale Acquirente/Venditore')
      const resource = { ...pa, recordType: 'Potenziale Acquirente/Venditore' };
      if (pa.data_richiamo) {
        allEvents.push({
          title: eventLabel('Richiamo Potenziale', pa, 'Potenziale Acquirente/Venditore', agent?.name),
          start: new Date(pa.data_richiamo),
          end: new Date(pa.data_richiamo),
          allDay: true,
          resource,
          color: '#48bb78',
          agente_id: pa.agente_id,
          role: getRole(pa.agente_id)
        });
      }
    });

    // TELEMARKETING (comportamento invariato: mostra già il cliente)
    telemarketing.forEach(tm => {
        const resource = { ...tm, recordType: 'Telemarketing' };
        if (tm.data_ultimo_richiamo) {
            allEvents.push({
                title: `Richiamo TMK: ${getClientLabel(tm, 'Telemarketing')}`,
                start: new Date(tm.data_ultimo_richiamo),
                end: new Date(tm.data_ultimo_richiamo),
                allDay: true,
                resource,
                color: '#ed8936', // Arancione scuro
                agente_id: null, 
                role: 'telemarketing'
            });
        }
    });

    // APPUNTAMENTI
    appointments.forEach(appointment => {
      const agent = agentMap[appointment.agente_id];
      const resource = { ...appointment, recordType: 'Appuntamento' };
      let title = appointment.title;
      if (showClientLabel) {
        const linked = appointment.related_record_id && appointment.related_table
          ? recordLookup.get(`${appointment.related_table}:${appointment.related_record_id}`)
          : null;
        if (linked) {
          title = `Appuntamento: ${getClientLabel(linked.record, linked.recordType, agent?.name)}`;
        } else if (typeof appointment.title === 'string' && appointment.title.trim()) {
          title = appointment.title; // titolo libero, nessun cliente risolvibile
        } else {
          title = `Appuntamento: ${getClientLabel(null, 'Appuntamento', agent?.name)}`;
        }
      }
      allEvents.push({
        title,
        start: new Date(appointment.start_time),
        end: new Date(appointment.end_time),
        allDay: false,
        resource,
        color: '#a0aec0',
        agente_id: appointment.agente_id,
        role: getRole(appointment.agente_id)
      });
    });

    // FILTERING LOGIC
    let filteredEvents = allEvents;
    if (['admin', 'super_admin'].includes(userRole)) {
        if (view === 'telemarketing') {
            filteredEvents = allEvents.filter(e => e.role === 'telemarketing');
        } else {
            // Admin and Super Admin see all agents, admins, super admins, and general appointments
            filteredEvents = allEvents.filter(e => 
                e.role === 'agente' || 
                e.role === 'admin' || 
                e.role === 'super_admin' || 
                e.recordType === 'Appuntamento'
            );
        }
    } else if (userRole === 'agente') {
        filteredEvents = allEvents.filter(e => e.agente_id === user.id && (e.role === 'agente' || e.role === 'admin' || e.role === 'super_admin'));
    } else if (userRole === 'telemarketing') {
        // A telemarketer user should only see telemarketing events
        filteredEvents = allEvents.filter(e => e.role === 'telemarketing');
    } else {
        filteredEvents = [];
    }

    // Apply search filter if searchTerm is specified
    if (searchTerm.trim() !== '') {
        const lowerTerm = searchTerm.toLowerCase();
        filteredEvents = filteredEvents.filter(e => {
            const check = (val) => {
                if (val === null || val === undefined) return false;
                return String(val).toLowerCase().includes(lowerTerm);
            };

            if (check(e.title)) return true;
            
            const agentName = agentMap[e.agente_id]?.name;
            if (check(agentName)) return true;

            const res = e.resource || {};
            const fieldsToCheck = [
                'codice', 'numero', 'nome', 'cognome', 'nome_proprietario', 'cognome_proprietario',
                'citta', 'indirizzo', 'zona', 'title', 'note', 'luogo', 'numero_rivendita', 'nome_azienda'
            ];
            
            return fieldsToCheck.some(field => check(res[field]));
        });
    }

    return filteredEvents;
  }, [activities, properties, potentialTobacconists, potentialActivities, telemarketing, appointments, agentMap, user, userRole, view, searchTerm, showClientLabel]);

  const eventStyleGetter = (event) => {
    let backgroundColor = event.color;
    // For agent-related events, use their specific color
    if (event.agente_id && agentMap[event.agente_id] && event.role !== 'telemarketing') {
      backgroundColor = agentMap[event.agente_id].color;
    }
    
    const style = {
      backgroundColor,
      borderRadius: '5px',
      opacity: 0.8,
      color: 'white',
      border: '0px',
      display: 'block',
    };
    return {
      style: style,
    };
  };

  const handleSelectEvent = (event) => {
    if (onEventClick) {
      onEventClick(event.resource);
    }
  };

  return (
    <div className="h-[75vh] bg-white dark:bg-gray-800 p-4 rounded-lg shadow-md flex flex-col">
      {['admin', 'super_admin'].includes(userRole) && (
        <div className="mb-4 flex justify-center">
          <Tabs value={view} onValueChange={setView} className="w-auto">
            <TabsList>
              <TabsTrigger value="agenti">Agenti</TabsTrigger>
              <TabsTrigger value="telemarketing">Telemarketing</TabsTrigger>
            </TabsList>
          </Tabs>
        </div>
      )}
      <div className="flex-grow">
        <BigCalendar
          localizer={localizer}
          events={events}
          startAccessor="start"
          endAccessor="end"
          style={{ height: '100%' }}
          messages={{
            next: "Successivo",
            previous: "Precedente",
            today: "Oggi",
            month: "Mese",
            week: "Settimana",
            day: "Giorno",
            agenda: "Agenda",
            date: "Data",
            time: "Ora",
            event: "Evento",
            noEventsInRange: "Nessun evento in questo intervallo.",
            showMore: total => `+${total} più`,
          }}
          culture="it"
          eventPropGetter={eventStyleGetter}
          onSelectEvent={handleSelectEvent}
        />
      </div>
    </div>
  );
};

export default CustomCalendar;