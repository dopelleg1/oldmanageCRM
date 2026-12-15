import React, { createContext, useState, useContext, useEffect, useCallback, useRef } from 'react';
import { supabase } from '@/lib/customSupabaseClient';
import { useToast } from '@/components/ui/use-toast';
import { useAuth } from '@/contexts/SupabaseAuthContext';

const REALTIME_TABLES = [
    'properties',
    'commercial_activities',
    'potential_activities',
    'potential_tobacconists',
    'telemarketing_contacts',
    'appointments',
    'agents',
];

const DataContext = createContext();

export const useData = () => useContext(DataContext);

const generateColor = (id) => {
    let hash = 0;
    for (let i = 0; i < id.length; i++) {
        hash = id.charCodeAt(i) + ((hash << 5) - hash);
    }
    let color = '#';
    for (let i = 0; i < 3; i++) {
        const value = (hash >> (i * 8)) & 0xFF;
        color += ('00' + value.toString(16)).substr(-2);
    }
    return color;
};

export const DataProvider = ({ children }) => {
    const [agents, setAgents] = useState([]);
    const [properties, setProperties] = useState([]);
    const [activities, setActivities] = useState([]);
    const [potentialTobacconists, setPotentialTobacconists] = useState([]);
    const [potentialActivities, setPotentialActivities] = useState([]);
    const [telemarketing, setTelemarketing] = useState([]);
    const [appointments, setAppointments] = useState([]);
    const [configurations, setConfigurations] = useState([]);
    const [documents, setDocuments] = useState([]);
    const [loading, setLoading] = useState(true);
    
    // Super Admin View State
    const [superAdminFilterMine, setSuperAdminFilterMine] = useState(false);

    const { toast } = useToast();
    const { user, userRole } = useAuth();

    // Cache timestamps and in-flight request trackers
    const lastFetchedAt = useRef({});
    const inFlightRequests = useRef({});
    const fetchAllDataPromise = useRef(null);
    const initialFetchedRef = useRef(false);

    const toggleSuperAdminFilter = useCallback(() => {
        setSuperAdminFilterMine(prev => !prev);
    }, []);

    const fetchData = useCallback(async (tableName, setter, recordType) => {
        const buildQuery = (includeFonte = true) => {
            let q;
            if (tableName === 'potential_activities') {
                const cols = includeFonte
                    ? 'id, type, nome, cognome, telefono, email, indirizzo, lat, lng, citta, zona, regione, agente_id, note, data_richiamo, created_at, budget, locali, mq, bagni, aggi, ricavo, categoria, caratteristiche, stato_presa_in_carico, numero, stato, anagrafica_type, allegati_urls, phone_2, fonte_chiamata'
                    : 'id, type, nome, cognome, telefono, email, indirizzo, lat, lng, citta, zona, regione, agente_id, note, data_richiamo, created_at, budget, locali, mq, bagni, aggi, ricavo, categoria, caratteristiche, stato_presa_in_carico, numero, stato, anagrafica_type, allegati_urls, phone_2';
                q = supabase.from(tableName).select(cols);
            } else {
                q = supabase.from(tableName).select('*');
            }
            
            const tablesWithAgentId = ['properties', 'commercial_activities', 'potential_tobacconists', 'potential_activities', 'appointments', 'telemarketing_contacts'];
            
            if (tablesWithAgentId.includes(tableName)) {
                if (userRole === 'super_admin' && superAdminFilterMine) {
                    q = q.eq('agente_id', user.id);
                }
            }
            
            if (tableName === 'potential_activities') {
                q = q.order('created_at', { ascending: false });
            } else if (['commercial_activities', 'properties'].includes(tableName)) {
                q = q.order('numero', { ascending: false }); 
            } else if (tableName === 'potential_tobacconists') {
                q = q.order('created_at', { ascending: false });
            } else if (tableName === 'telemarketing_contacts') {
                q = q.order('created_at', { ascending: false });
            } else if (tableName === 'documents') {
                q = q.order('created_at', { ascending: false });
            }
            return q;
        };

        let allData = [];
        let page = 0;
        const pageSize = 1000;
        let hasMore = true;
        let query = buildQuery(true);

        try {
            while (hasMore) {
                const { data, error } = await query.range(page * pageSize, (page + 1) * pageSize - 1);
                if (error) {
                    if (tableName === 'potential_activities' && error.message && error.message.includes('fonte_chiamata')) {
                        console.warn("Colonna fonte_chiamata non ancora creata nel database. Caricamento senza fonte_chiamata.");
                        query = buildQuery(false);
                        page = 0;
                        allData = [];
                        continue;
                    }
                    throw error;
                }
                if (data && data.length > 0) {
                    allData = [...allData, ...data];
                    if (data.length < pageSize) {
                        hasMore = false;
                    }
                } else {
                    hasMore = false;
                }
                page++;
                if (page > 50) hasMore = false; 
            }
        } catch (error) {
            toast({ title: `Errore caricamento ${tableName}`, description: error.message, variant: "destructive" });
            return [];
        }
        
        if (tableName === 'agents') {
            const agentsWithColors = allData.map(agent => ({
                ...agent,
                color: agent.color || generateColor(agent.id)
            }));
            setter(agentsWithColors);
            return agentsWithColors;
        }
        
        const formattedData = recordType ? allData.map(item => ({ ...item, recordType })) : allData;
        setter(formattedData);
        return formattedData;
    }, [toast, user, userRole, superAdminFilterMine]);

    // Table to setter and recordType mapping
    const tableConfigMap = useRef({
        'agents': { setter: setAgents, recordType: 'Agente' },
        'configurations': { setter: setConfigurations },
        'documents': { setter: setDocuments },
        'properties': { setter: setProperties, recordType: 'Immobile' },
        'commercial_activities': { setter: setActivities, recordType: 'Attività Commerciale' },
        'potential_tobacconists': { setter: setPotentialTobacconists, recordType: 'Potenziale Tabaccheria' },
        'potential_activities': { setter: setPotentialActivities, recordType: 'Potenziale Acquirente/Venditore' },
        'appointments': { setter: setAppointments, recordType: 'Appuntamento' },
        'telemarketing_contacts': { setter: setTelemarketing, recordType: 'Telemarketing' }
    });

    // Fetch a single table on-demand with caching and deduplication
    const fetchTable = useCallback(async (tableName, force = false) => {
        if (!user || !userRole) return [];
        
        const CACHE_TTL_MS = 3 * 60 * 1000; // 3 minutes cache per table
        const now = Date.now();
        const last = lastFetchedAt.current[tableName] || 0;
        
        if (!force && (now - last < CACHE_TTL_MS)) {
            return;
        }

        if (inFlightRequests.current[tableName]) {
            return inFlightRequests.current[tableName];
        }

        const config = tableConfigMap.current[tableName];
        if (!config) return [];

        const requestPromise = (async () => {
            try {
                const data = await fetchData(tableName, config.setter, config.recordType);
                lastFetchedAt.current[tableName] = Date.now();
                return data;
            } finally {
                delete inFlightRequests.current[tableName];
            }
        })();

        inFlightRequests.current[tableName] = requestPromise;
        return requestPromise;
    }, [user, userRole, fetchData]);

    const fetchAllData = useCallback(async ({ force = false } = {}) => {
        if (!user || !userRole) return;
        
        if (fetchAllDataPromise.current) {
            return fetchAllDataPromise.current;
        }

        const p = (async () => {
            setLoading(true);
            try {
                const tablesToFetch = ['agents', 'configurations', 'documents'];

                if (['admin', 'agente', 'telemarketing', 'super_admin'].includes(userRole)) {
                    tablesToFetch.push('properties', 'commercial_activities', 'potential_tobacconists', 'potential_activities', 'appointments');
                }
                
                if (['admin', 'agente', 'telemarketing', 'super_admin'].includes(userRole)) {
                    tablesToFetch.push('telemarketing_contacts');
                }

                await Promise.all(tablesToFetch.map(tbl => fetchTable(tbl, force)));
            } finally {
                setLoading(false);
                fetchAllDataPromise.current = null;
            }
        })();

        fetchAllDataPromise.current = p;
        return p;
    }, [user, userRole, fetchTable]);

    // Initial fetch: run once when user and userRole are ready
    useEffect(() => {
        if (user && userRole && !initialFetchedRef.current) {
            initialFetchedRef.current = true;
            fetchAllData({ force: false });
        }
    }, [user, userRole, fetchAllData]);

    const updateRecord = (tableName, updatedRecord) => {
        const setterMap = {
            'agents': setAgents,
            'properties': setProperties,
            'commercial_activities': setActivities,
            'potential_tobacconists': setPotentialTobacconists,
            'potential_activities': setPotentialActivities,
            'telemarketing_contacts': setTelemarketing,
            'appointments': setAppointments,
            'configurations': setConfigurations,
            'documents': setDocuments,
        };
        const setter = setterMap[tableName];
        if (setter) {
            setter(prev => prev.map(item => item.id === updatedRecord.id ? { ...item, ...updatedRecord, recordType: item.recordType } : item));
        }
    };

    const updateRecordLocally = (tableName, recordId, updatedData) => {
        const setterMap = {
            'agents': setAgents,
            'properties': setProperties,
            'commercial_activities': setActivities,
            'potential_tobacconists': setPotentialTobacconists,
            'potential_activities': setPotentialActivities,
            'telemarketing_contacts': setTelemarketing,
            'appointments': setAppointments,
            'configurations': setConfigurations,
            'documents': setDocuments,
        };
        const setter = setterMap[tableName];
        if (setter) {
            // Check ownership to remove if no longer owner
            if (userRole === 'agente' || userRole === 'telemarketing') {
                const newAgenteId = updatedData.agente_id;
                const newOperatoreId = updatedData.operatore_id;
                
                const isStillOwner = (newAgenteId === user.id) || (newOperatoreId === user.id);
                
                if (!isStillOwner && (newAgenteId !== undefined || newOperatoreId !== undefined)) {
                     // Remove record locally
                     setter(prev => prev.filter(item => item.id !== recordId));
                     return;
                }
            }

            // Update record locally
            setter(prev => prev.map(item => item.id === recordId ? { ...item, ...updatedData, recordType: item.recordType } : item));
        }
    };

    const addRecord = (tableName, newRecord, recordType) => {
        const setterMap = {
            'agents': setAgents,
            'properties': setProperties,
            'commercial_activities': setActivities,
            'potential_tobacconists': setPotentialTobacconists,
            'potential_activities': setPotentialActivities,
            'telemarketing_contacts': setTelemarketing,
            'appointments': setAppointments,
            'configurations': setConfigurations,
            'documents': setDocuments,
        };
        const setter = setterMap[tableName];
        if (setter) {
            const recordToAdd = recordType ? { ...newRecord, recordType } : newRecord;
            setter(prev => [recordToAdd, ...prev]); 
        }
    };
    
    const deleteRecord = (tableName, recordId) => {
        const setterMap = {
            'configurations': setConfigurations,
            'potential_tobacconists': setPotentialTobacconists,
            'potential_activities': setPotentialActivities,
            'telemarketing_contacts': setTelemarketing,
            'properties': setProperties,
            'commercial_activities': setActivities,
            'documents': setDocuments,
        };
        const setter = setterMap[tableName];
        if (setter) {
            setter(prev => prev.filter(item => item.id !== recordId));
        }
    };

    // Realtime subscription + fallback (focus/visibility + polling leggero)
    useEffect(() => {
        if (!user || !userRole) return;

        // Refetch di una singola tabella bypassando la cache; no-op se non è tra quelle caricate per ruolo.
        const refetchTable = (tableName) => {
            const config = tableConfigMap.current[tableName];
            if (!config) return;
            const tablesForRole = ['agents', 'configurations', 'documents'];
            if (['admin', 'agente', 'telemarketing', 'super_admin'].includes(userRole)) {
                tablesForRole.push('properties', 'commercial_activities', 'potential_tobacconists', 'potential_activities', 'appointments', 'telemarketing_contacts');
            }
            if (!tablesForRole.includes(tableName)) return;
            // Forza il refetch ignorando la cache (fetchTable applica già deduplica in-flight)
            lastFetchedAt.current[tableName] = 0;
            fetchTable(tableName, true).catch((err) => {
                console.warn(`[realtime] refetch ${tableName} fallito:`, err?.message || err);
            });
        };

        // Debounce per tabella: coalesca burst di eventi e evita doppioni con update/add locali.
        const debounceTimers = {};
        const scheduleRefetch = (tableName) => {
            if (!tableName) return;
            if (debounceTimers[tableName]) clearTimeout(debounceTimers[tableName]);
            debounceTimers[tableName] = setTimeout(() => {
                delete debounceTimers[tableName];
                refetchTable(tableName);
            }, 700);
        };

        // Subscription Realtime (best-effort). Se non abilitata, l'app continua normalmente.
        let channel;
        try {
            channel = supabase.channel(`crm-data-${user.id}`);
            REALTIME_TABLES.forEach((tableName) => {
                channel.on(
                    'postgres_changes',
                    { event: '*', schema: 'public', table: tableName },
                    () => scheduleRefetch(tableName)
                );
            });
            channel.subscribe((status) => {
                    if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
                        console.warn('[realtime] subscription non attiva:', status, '(fallback polling/focus attivo)');
                    }
                });
        } catch (err) {
            console.warn('[realtime] impossibile attivare la subscription, uso solo fallback:', err?.message || err);
            channel = null;
        }

        // Fallback: refetch al ritorno focus/visibilità + polling leggero solo a pagina visibile.
        const refetchRelevant = () => {
            if (document.visibilityState !== 'visible') return;
            REALTIME_TABLES.forEach((tbl) => refetchTable(tbl));
        };

        const handleFocus = () => refetchRelevant();
        const handleVisibility = () => {
            if (document.visibilityState === 'visible') refetchRelevant();
        };

        window.addEventListener('focus', handleFocus);
        document.addEventListener('visibilitychange', handleVisibility);

        const pollId = setInterval(() => {
            if (document.visibilityState === 'visible') refetchRelevant();
        }, 30000);

        return () => {
            window.removeEventListener('focus', handleFocus);
            document.removeEventListener('visibilitychange', handleVisibility);
            clearInterval(pollId);
            Object.values(debounceTimers).forEach(clearTimeout);
            if (channel) {
                try {
                    supabase.removeChannel(channel);
                } catch (err) {
                    console.warn('[realtime] errore cleanup channel:', err?.message || err);
                }
            }
        };
    }, [user, userRole, fetchTable]);

    const value = {
        agents,
        properties,
        activities,
        potentialTobacconists,
        potentialActivities,
        telemarketing,
        appointments,
        configurations,
        documents,
        loading,
        fetchAllData,
        fetchTable,
        updateRecord,
        updateRecordLocally,
        addRecord,
        deleteRecord,
        superAdminFilterMine,
        toggleSuperAdminFilter,
    };

    return (
        <DataContext.Provider value={value}>
            {children}
        </DataContext.Provider>
    );
};