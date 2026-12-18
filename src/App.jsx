import React, { useEffect, useRef, useState } from 'react';
import {
  LayoutDashboard, Building2, TrendingUp, MessageCircle, CalendarDays,
  BookOpen, FlaskConical, Headphones, Bot, BarChart3, CreditCard,
  Settings, Plus, Search, Bell, MoreHorizontal, X, LifeBuoy,
  ChevronDown, CheckCircle2, ArrowUpRight, Send, Download, Sparkles,
  Instagram, Globe2, Workflow
} from 'lucide-react';
import { supabase, isSupabaseConfigured } from './lib/supabase.js';
import { Badge, Button, Card, EmptyState, ErrorState, LoadingState, PageHeading, Table } from './components/ui.jsx';
import { AppointmentsPage, KnowledgeBase, TestingLab, HumanHandover, IntegrationsPage, AnalyticsPage, PaymentsPage, SettingsPage } from './pages/Remaining.jsx';
import NotificationsPage from './pages/Notifications.jsx';
import {
  loadClients, saveClient, loadLeads, saveLead, loadConversations,
  loadMessages, sendWhatsApp, updateConversation, loadAppointments,
  saveAppointment, loadArticles, saveArticle, deleteArticle,
  loadChannelConnections, loadProfile, saveProfile, loadClientSettings,
  saveClientSetting
} from './lib/database.js';

const menu = [
  ['WORKSPACE', ['Overview', 'Clients', 'Leads & Sales', 'Unified Inbox', 'Appointments']],
  ['AI OPERATIONS', ['Knowledge Base', 'Testing Lab', 'Human Handover', 'AI Integrations']],
  ['REPORTING', ['Analytics & Reports', 'Payments', 'Notifications']],
  ['CONFIGURATION', ['Settings']],
];
const icons = {
  Overview: LayoutDashboard, Clients: Building2, 'Leads & Sales': TrendingUp,
  'Unified Inbox': MessageCircle, Appointments: CalendarDays,
  'Knowledge Base': BookOpen, 'Testing Lab': FlaskConical,
  'Human Handover': Headphones, 'AI Integrations': Bot,
  'Analytics & Reports': BarChart3, Payments: CreditCard, Notifications: Bell, Settings,
};
const CLIENT_STATUSES = ['prospect', 'onboarding', 'active', 'paused', 'closed'];
const LEAD_STATUSES = ['new', 'contacted', 'qualified', 'converted', 'lost'];
const APPOINTMENT_STATUSES = ['requested', 'confirmed', 'completed', 'cancelled', 'no_show'];
const ASSISTANCE_TYPES = ['ai_assisted', 'staff_assisted', 'unassigned'];
const LANGUAGE_OPTIONS = ['English', 'Kinyarwanda', 'French'];

export default function App() {
  const [page, setPage] = useState('Overview');
  const [mobile, setMobile] = useState(false);
  const [profile, setProfile] = useState(null);
  const [user, setUser] = useState(null);
  const [notificationClientId, setNotificationClientId] = useState('');
  const [unreadCount, setUnreadCount] = useState(0);
  const [unreadCountError, setUnreadCountError] = useState('');
  const notificationClientIdRef = useRef('');
  const notificationCountRequestRef = useRef(0);

  useEffect(() => {
    supabase?.auth.getUser().then(({ data }) => setUser(data?.user || null));
    supabase?.auth.getSession().then(({ data }) => {
      if (data?.session?.user) loadProfile(data.session.user).then(setProfile);
    });
  }, []);

  const profileName = [profile?.full_name, profile?.name, profile?.display_name]
    .find(value => typeof value === 'string' && value.trim());
  const displayName = profileName || (
    typeof user?.email === 'string' && user.email.includes('@')
      ? user.email.split('@')[0]
      : 'Workspace'
  );

  function navigate(next) {
    setPage(next);
    setMobile(false);
  }

  function selectNotificationClient(clientId) {
    notificationCountRequestRef.current += 1;
    notificationClientIdRef.current = clientId;
    setNotificationClientId(clientId);
    setUnreadCount(0);
    setUnreadCountError('');
  }

  async function loadUnreadCount(clientId = notificationClientIdRef.current) {
    const requestId = ++notificationCountRequestRef.current;

    if (!supabase) {
      const error = new Error('Supabase is not configured.');
      setUnreadCount(0);
      setUnreadCountError(error.message);
      return { count: null, error };
    }

    try {
      let query = supabase
        .from('notifications')
        .select('id', { count: 'exact', head: true })
        .eq('is_read', false);

      // Without a selected client, RLS determines which notifications
      // the authenticated user is allowed to count.
      if (clientId) query = query.eq('client_id', clientId);

      const { count, error } = await query;
      if (error) throw error;

      // Ignore stale responses if the selected client changed while loading.
      if (
        requestId === notificationCountRequestRef.current &&
        notificationClientIdRef.current === clientId
      ) {
        setUnreadCount(count ?? 0);
        setUnreadCountError('');
      }

      return { count: count ?? 0, error: null };
    } catch (error) {
      console.error('Failed to load unread notifications:', error);

      if (
        requestId === notificationCountRequestRef.current &&
        notificationClientIdRef.current === clientId
      ) {
        setUnreadCountError(
          error.message || 'Notification count could not be loaded.'
        );
      }

      return { count: null, error };
    }
  }

  function refreshNotificationBadge() {
    return loadUnreadCount(notificationClientIdRef.current);
  }

  useEffect(() => {
    if (!supabase) return undefined;

    const refresh = () => loadUnreadCount(notificationClientId);
    const refreshWhenVisible = () => {
      if (document.visibilityState === 'visible') refresh();
    };

    // Load immediately on app entry, even before a client is selected.
    refresh();

    // Refresh periodically and when the user returns to the tab.
    const intervalId = window.setInterval(refresh, 15000);
    window.addEventListener('focus', refresh);
    document.addEventListener('visibilitychange', refreshWhenVisible);

    return () => {
      window.clearInterval(intervalId);
      window.removeEventListener('focus', refresh);
      document.removeEventListener('visibilitychange', refreshWhenVisible);
    };
  }, [notificationClientId]);

  function renderPage() {
    const props = { navigate, user, onNotificationCreated: refreshNotificationBadge };
    if (page === 'Overview') return <Overview {...props} />;
    if (page === 'Clients') return <ClientsPage {...props} />;
    if (page === 'Leads & Sales') return <LeadsPage {...props} />;
    if (page === 'Unified Inbox') return <UnifiedInbox {...props} />;
    if (page === 'Appointments') return <AppointmentsPage {...props} />;
    if (page === 'Knowledge Base') return <KnowledgeBase {...props} />;
    if (page === 'Testing Lab') return <TestingLab {...props} />;
    if (page === 'Human Handover') return <HumanHandover {...props} />;
    if (page === 'AI Integrations') return <IntegrationsPage {...props} />;
    if (page === 'Analytics & Reports') return <AnalyticsPage {...props} />;
    if (page === 'Payments') return <PaymentsPage {...props} />;
    if (page === 'Notifications') return <NotificationsPage
      {...props}
      clientId={notificationClientId}
      onClientChange={selectNotificationClient}
      unreadCount={unreadCount}
      unreadCountError={unreadCountError}
      loadUnreadCount={loadUnreadCount}
    />;
    return <SettingsPage {...props} />;
  }

  return (
    <div className="shell">
      {mobile && <div className="scrim" aria-hidden="true" onClick={() => setMobile(false)} />}
      <aside id="primary-navigation" className={`sidebar ${mobile ? 'show' : ''}`}>
        <div className="brand">
          <span className="brandicon"><Sparkles /></span>
          <div><b>AI BASED</b><small>SOLUTIONS</small></div>
          <button className="closemobile" type="button" aria-label="Close navigation menu" onClick={() => setMobile(false)}><X /></button>
        </div>
        <div className="workspace"><span>AI</span><div><b>AI Based Solutions</b><small>Platform workspace</small></div><ChevronDown /></div>
        <nav>
          {menu.map(([group, items]) => (
            <div className="navgroup" key={group}>
              <small>{group}</small>
              {items.map((item) => {
                const Icon = icons[item];
                return <button key={item} className={`navitem ${page === item ? 'active' : ''}`} onClick={() => navigate(item)}>
                  <Icon size={17} /><span>{item}</span>
                </button>;
              })}
            </div>
          ))}
        </nav>
        <div className="sidebottom">
          <div className="help"><LifeBuoy /><b>Need support?</b><p>Contact your platform administrator.</p></div>
          <div className="user"><span>{String(displayName ?? 'U').trim().slice(0, 1).toUpperCase()}</span><div><b>{displayName}</b><small>{typeof user?.email === 'string' ? user.email : 'Authenticated user'}</small></div></div>
        </div>
      </aside>
      <main>
        <header className="topbar">
          <button className="hamb" type="button" aria-label="Open navigation menu" aria-expanded={mobile} aria-controls="primary-navigation" onClick={() => setMobile(true)}>☰</button>
          <div className="crumb">Workspace <b>/</b> {page}</div>
          <div className="topright"><button className="notification-bell" type="button" aria-label={`Notifications${unreadCount ? `, ${unreadCount} unread` : ''}`} onClick={() => navigate('Notifications')}><Bell className="bell" />{unreadCount > 0 && <span className="notification-count">{unreadCount > 99 ? '99+' : unreadCount}</span>}</button><div className="topavatar">{String(displayName || 'U').trim().slice(0, 1).toUpperCase()}</div></div>
        </header>
        <div className="content">{renderPage()}</div>
      </main>
    </div>
  );
}

function Modal({ title, onClose, children }) {
  return <div className="backdrop" role="dialog" aria-modal="true"><div className="modal"><div className="modalhead"><div><small>AI BASED SOLUTIONS</small><h2>{title}</h2></div><button onClick={onClose}><X /></button></div>{children}</div></div>;
}

function Overview({ navigate, user }) {
  const [state, setState] = useState({ loading: true, error: '', clients: [], conversations: [], appointments: [], handovers: [], profile: null });
  async function load() {
    setState(s => ({ ...s, loading: true, error: '' }));
    try {
      const [clientsRes, convRes, apptRes] = await Promise.all([
        supabase.from('clients').select('*').order('created_at', { ascending: false }),
        supabase.from('conversations').select('*').order('updated_at', { ascending: false }),
        supabase.from('appointments').select('*').order('starts_at', { ascending: true }),
      ]);
      const errors = [clientsRes.error, convRes.error, apptRes.error].filter(Boolean);
      if (errors.length) throw errors[0];
      let profile = null;
      if (user?.id) profile = (await supabase.from('profiles').select('*').eq('id', user.id).maybeSingle()).data;
      const conv = convRes.data || [];
      setState({ loading: false, error: '', clients: clientsRes.data || [], conversations: conv, appointments: apptRes.data || [],
        handovers: conv.filter(c =>
          ['staff_assisted', 'unassigned'].includes(c.assistance_type) &&
          !['resolved', 'closed'].includes(String(c.status || '').toLowerCase())
        ), profile });
    } catch (error) { setState(s => ({ ...s, loading: false, error: error.message })); }
  }
  useEffect(() => { load(); }, []);
  if (state.loading) return <LoadingState text="Loading workspace overview..." />;
  if (state.error) return <ErrorState error={state.error} onRetry={load} />;
  const profileName = [state.profile?.full_name, state.profile?.name, state.profile?.display_name]
    .find(value => typeof value === 'string' && value.trim());
  const name = profileName || (
    typeof user?.email === 'string' && user.email.includes('@')
      ? user.email.split('@')[0]
      : 'there'
  );
  const active = state.clients.filter(c => c.status === 'active').length;
  const open = state.conversations.filter(c => c.status !== 'resolved').length;
  return <>
    <PageHeading title={`Good morning, ${name}`} desc="Live workspace activity from Supabase." />
    <div className="kpis">
      {[
        ['Total clients', state.clients.length, Building2],
        ['Active clients', active, CheckCircle2],
        ['Conversations', state.conversations.length, MessageCircle],
        ['Open conversations', open, ClockCount],
      ].map(([label, value, Icon]) => <Card cls="kpi" key={label}><div className="klabel">{label}<span><Icon size={17}/></span></div><strong>{value}</strong></Card>)}
    </div>
    <div className="twocol">
      <Card><div className="cardhead"><div><h3>Recent clients</h3><p>Latest accounts</p></div><button className="link" onClick={() => navigate('Clients')}>View all <ArrowUpRight /></button></div>
        {state.clients.length ? state.clients.slice(0,5).map(c => <div className="clientrow" key={c.id}><span className="avatar">{String(c.business_name || 'U').trim().slice(0, 1).toUpperCase()}</span><div className="grow"><b>{c.business_name}</b><small>{c.business_type || 'Industry not set'} · {[c.city,c.country].filter(Boolean).join(', ')}</small></div><Badge>{c.status}</Badge></div>) : <EmptyState title="No clients" description="Add the first client account." action={<Button onClick={() => navigate('Clients')} icon={<Plus/>}>Add client</Button>} />}
      </Card>
      <Card><div className="cardhead"><div><h3>Staff Responses Required</h3><p>Conversations waiting for a staff member</p></div></div>
        {state.handovers.length ? state.handovers.slice(0,5).map(c => <button className="attention" key={c.id} onClick={() => navigate('Unified Inbox')}><span><b>{c.contact_name || c.customer_name || 'Unknown contact'}</b><small>{c.channel || 'Channel not set'}</small></span><ArrowUpRight /></button>) : <EmptyState title="No outstanding handovers" description="There are no conversations waiting for staff." />}
      </Card>
    </div>
  </>;
}

function LeadsPage({ user }) {
  const [rows,setRows]=useState([]),[clients,setClients]=useState([]),[loading,setLoading]=useState(true),[error,setError]=useState('');
  const [search,setSearch]=useState(''),[status,setStatus]=useState('All'),[modal,setModal]=useState(null),[saving,setSaving]=useState(false);
  async function load(){setLoading(true);setError('');try{const [leadResponse,clientResponse]=await Promise.all([loadLeads(),loadClients()]);if(leadResponse.error){setError(leadResponse.error.message);setLoading(false);return;}if(clientResponse.error){setError(clientResponse.error.message);setLoading(false);return;}setRows(leadResponse.data||[]);setClients(clientResponse.data||[]);}catch(e){setError(e.message);}setLoading(false);}
  useEffect(()=>{load();},[]);
  async function save(e){e.preventDefault();setSaving(true);setError('');const f=new FormData(e.currentTarget);const payload=Object.fromEntries(f.entries());payload.client_id=payload.client_id||null;if(!payload.name?.trim()&&!payload.full_name?.trim()){setError('Lead name is required.');setSaving(false);return;}if(!modal.id)payload.created_by=user?.id;payload.updated_at=new Date().toISOString();const {error}=await saveLead(payload,modal.id);if(error)setError(error.message);else{setModal(null);await load();}setSaving(false);}
  const visible=rows.filter(r=>[r.name,r.full_name,r.email,r.phone,r.source,r.status].join(' ').toLowerCase().includes(search.toLowerCase())&&(status==='All'||r.status===status));
  return <>
    <PageHeading title="Leads & Sales" desc="Track real prospects and their status." action={<Button onClick={()=>setModal({})} icon={<Plus/>}>Add lead</Button>}/>
    <div className="toolbar"><div className="search"><Search/><input placeholder="Search leads..." value={search} onChange={e=>setSearch(e.target.value)}/></div><select className="filter-select" value={status} onChange={e=>setStatus(e.target.value)}><option>All</option>{LEAD_STATUSES.map(s=><option key={s}>{s}</option>)}</select></div>
    {loading?<LoadingState/>:error?<ErrorState error={error} onRetry={load}/>:<Card><Table heads={['LEAD','CONTACT','SOURCE','CLIENT','STATUS','']} rows={visible.map(r=><tr key={r.id}><td><b>{r.name||r.full_name||'Unnamed lead'}</b></td><td><b>{r.email||'—'}</b><small>{r.phone||'—'}</small></td><td>{r.source||'—'}</td><td>{clients.find(c=>c.id===r.client_id)?.business_name||'—'}</td><td><Badge>{r.status}</Badge></td><td><button className="iconbtn" onClick={()=>setModal(r)}><MoreHorizontal/></button></td></tr>)} empty={<EmptyState title="No leads" description="Create a lead when a prospect is identified." action={<Button onClick={()=>setModal({})}>Add lead</Button>}/>}/></Card>}
    {modal&&<Modal title={modal.id?'Edit lead':'Add lead'} onClose={()=>setModal(null)}><form onSubmit={save}>{error&&<div className="auth-error">{error}</div>}<label>Name *<input name="name" defaultValue={modal.name||modal.full_name||''} required/></label><label>Email<input name="email" type="email" defaultValue={modal.email||''}/></label><label>Phone<input name="phone" defaultValue={modal.phone||''}/></label><label>Source<input name="source" defaultValue={modal.source||''}/></label><label>Client<select name="client_id" defaultValue={modal.client_id||''}><option value="">No client</option>{clients.map(c=><option value={c.id} key={c.id}>{c.business_name}</option>)}</select></label><label>Status<select name="status" defaultValue={modal.status||'new'}>{LEAD_STATUSES.map(s=><option key={s}>{s}</option>)}</select></label><label>Notes<textarea name="notes" defaultValue={modal.notes||''}/></label><div className="modalactions"><Button secondary onClick={()=>setModal(null)}>Cancel</Button><Button type="submit" disabled={saving}>{saving?'Saving...':'Save lead'}</Button></div></form></Modal>}
  </>;
}

function UnifiedInbox({ user }) {
  const [clients,setClients]=useState([]),[clientId,setClientId]=useState(''),[conversations,setConversations]=useState([]),[selected,setSelected]=useState(null),[messages,setMessages]=useState([]);
  const [loading,setLoading]=useState(true),[error,setError]=useState(''),[search,setSearch]=useState(''),[filter,setFilter]=useState('All'),[reply,setReply]=useState(''),[sending,setSending]=useState(false);
  async function loadConvs(){setLoading(true);setError('');const res=await loadConversations(clientId||null);if(res.error)setError(res.error.message);else setConversations(res.data||[]);setLoading(false);}
  async function loadConvMessages(c){setSelected(c);setMessages([]);const res=await loadMessages(c.id);if(res.error)setError(res.error.message);else setMessages(res.data||[]);}
  useEffect(()=>{loadClients().then(r=>{if(r.error)setError(r.error.message);else setClients(r.data||[]);}).catch(e=>setError(e.message));},[]);
  useEffect(()=>{loadConvs();},[clientId]);
  useEffect(()=>{
    if(!supabase)return;
    const channel=supabase.channel('unified-inbox').on('postgres_changes',{event:'*',schema:'public',table:'conversations'},()=>loadConvs()).on('postgres_changes',{event:'INSERT',schema:'public',table:'messages'},payload=>{if(selected&&payload.new.conversation_id===selected.id)setMessages(m=>[...m,payload.new]);}).subscribe();
    return()=>{supabase.removeChannel(channel);};
  },[clientId,selected?.id]);
  async function send(){if(!selected||!reply.trim())return;setSending(true);setError('');const {error}=await sendWhatsApp(selected.id,reply.trim());if(error)setError(error.message||String(error));else{setReply('');await loadMessages(selected.id).then(r=>{if(!r.error)setMessages(r.data||[]);});}setSending(false);}
  async function action(patch){if(!selected)return;setError('');const {error}=await updateConversation(selected.id,patch);if(error)setError(error.message);else{await loadConvs();await loadConvMessages({...selected,...patch});}}
  const visible=conversations.filter(c=>[c.contact_name,c.customer_name,c.channel,c.status,c.assistance_type].join(' ').toLowerCase().includes(search.toLowerCase())&&(filter==='All'||(filter==='Needs staff'?['staff_assisted','unassigned'].includes(c.assistance_type):c.status===filter)));
  return <>
    <PageHeading title="Unified Inbox" desc="Review real conversations and reply through connected channels."/>
    <div className="toolbar"><select className="filter-select" value={clientId} onChange={e=>setClientId(e.target.value)}><option value="">All clients</option>{clients.map(c=><option value={c.id} key={c.id}>{c.business_name}</option>)}</select><div className="search"><Search/><input placeholder="Search conversations..." value={search} onChange={e=>setSearch(e.target.value)}/></div></div>
    {error&&<ErrorState error={error}/>}
    <div className={`inbox ${selected ? 'has-selection' : ''}`}><div className="inboxlist"><div className="tabs">{['All','Needs staff','resolved'].map(x=><button className={filter===x?'on':''} onClick={()=>setFilter(x)} key={x}>{x}</button>)}</div>{loading?<LoadingState/>:visible.length?visible.map(c=><button className={'conversation '+(selected?.id===c.id?'selected':'')} onClick={()=>loadConvMessages(c)} key={c.id}><span className="avatar">{String(c.contact_name||c.customer_name||'U').trim().slice(0, 1).toUpperCase()}</span><span className="grow"><b>{c.contact_name||c.customer_name||'Unknown contact'}</b><small>{c.channel||'Channel not set'} · {c.status||'Status not set'}</small></span></button>):<EmptyState title="No conversations" description={clientId?'No conversations belong to this client.':'No conversations are available.'}/>}</div>
      <div className="chat">{selected?<><div className="chathead"><button className="mobile-back" type="button" onClick={()=>{setSelected(null);setMessages([]);setError('');}}>← Conversations</button><b>{selected.contact_name||selected.customer_name||'Unknown contact'}</b><Badge>{selected.status}</Badge></div><div className="chatbody">{messages.length ? messages.map(m => {
            const sender = String(m.sender_type || '').toLowerCase();
            const isOutgoing =
              m.direction === 'outbound' ||
              ['staff', 'ai', 'assistant', 'bot'].includes(sender);

            return (
              <div className={`bubble ${isOutgoing ? 'outgoing' : ''}`} key={m.id}>
                {m.content || m.body || m.text || ''}
                <small>
                  {['ai', 'assistant', 'bot'].includes(sender)
                    ? 'AI assistant · '
                    : sender === 'staff' ? 'Staff · ' : ''}
                  {m.created_at ? new Date(m.created_at).toLocaleString() : ''}
                </small>
              </div>
            );
          }) : <EmptyState title="No messages" description="This conversation has no message history."/>}</div><div className="reply"><input value={reply} onChange={e=>setReply(e.target.value)} onKeyDown={e=>e.key==='Enter'&&send()} placeholder={selected.channel==='whatsapp'?'Write a WhatsApp reply...':'WhatsApp replies only in this integration'} disabled={selected.channel&&selected.channel.toLowerCase()!=='whatsapp'}/><button onClick={send} disabled={sending||!reply.trim()}><Send/></button></div><div className="chatactions"><button onClick={()=>action({assistance_type:'staff_assisted',status:'open',assigned_to:user?.id})}><Headphones/> Take over</button><button onClick={()=>action({status:'resolved'})}><CheckCircle2/> Resolve</button>{selected.status==='resolved'&&<button onClick={()=>action({status:'open',assistance_type:'ai_assisted'})}>Reopen</button>}</div></>:<div className="chatbody"><EmptyState title="Select a conversation" description="Choose a conversation to view its message history."/></div>}</div>
    </div>
  </>;
}

function ClockCount(props) { return <span {...props}>◷</span>; }

function ClientsPage({ user }) {
  const [rows, setRows] = useState([]), [loading, setLoading] = useState(true), [error, setError] = useState('');
  const [search, setSearch] = useState(''), [modal, setModal] = useState(null), [saving, setSaving] = useState(false);
  async function load() { setLoading(true); setError(''); try { const response = await loadClients(); if (response.error) setError(response.error.message); else setRows(response.data || []); } catch(e) { setError(e.message); } setLoading(false); }
  useEffect(() => { load(); }, []);
  async function save(e) {
    e.preventDefault(); setSaving(true); setError('');
    const form = new FormData(e.currentTarget);
    const payload = Object.fromEntries(form.entries());
    if (!payload.business_name?.trim()) { setError('Business name is required.'); setSaving(false); return; }
    if (!modal.id) payload.created_by = user?.id;
    payload.updated_at = new Date().toISOString();
    const { error } = await saveClient(payload, modal.id);
    if (error) setError(error.message); else { setModal(null); await load(); }
    setSaving(false);
  }
  const visible = rows.filter(r => [r.business_name,r.business_type,r.email,r.phone,r.city,r.country].join(' ').toLowerCase().includes(search.toLowerCase()));
  return <>
    <PageHeading title="Clients" desc="Manage the businesses using your AI solutions." action={<Button onClick={() => setModal({})} icon={<Plus/>}>Add client</Button>} />
    <div className="toolbar"><div className="search"><Search/><input placeholder="Search clients..." value={search} onChange={e => setSearch(e.target.value)} /></div></div>
    {loading ? <LoadingState/> : error ? <ErrorState error={error} onRetry={load}/> : <Card><Table heads={['CLIENT','INDUSTRY','CONTACT','LOCATION','STATUS','']} rows={visible.map(r => <tr key={r.id}><td><b>{r.business_name}</b></td><td>{r.business_type || '—'}</td><td><b>{r.email || '—'}</b><small>{r.phone || '—'} · {r.website || '—'}</small></td><td>{[r.city,r.country].filter(Boolean).join(', ') || '—'}</td><td><Badge>{r.status}</Badge></td><td><button className="iconbtn" onClick={() => setModal(r)}><MoreHorizontal/></button></td></tr>)} empty={<EmptyState title="No clients" description="Add a client to start using the workspace." action={<Button onClick={() => setModal({})}>Add client</Button>} />}/></Card>}
    {modal && <Modal title={modal.id ? 'Edit client' : 'Add client'} onClose={() => setModal(null)}>
      <form onSubmit={save}>
        {error && <div className="auth-error">{error}</div>}
        <label>Business name *<input name="business_name" defaultValue={modal.business_name || ''} required /></label>
        <label>Industry<input name="business_type" defaultValue={modal.business_type || ''} /></label>
        <label>Email<input name="email" type="email" defaultValue={modal.email || ''} /></label>
        <label>Phone<input name="phone" defaultValue={modal.phone || ''} /></label>
        <label>Website<input name="website" defaultValue={modal.website || ''} /></label>
        <div className="form-grid"><label>Country<input name="country" defaultValue={modal.country || ''}/></label><label>City<input name="city" defaultValue={modal.city || ''}/></label></div>
        <label>Status<select name="status" defaultValue={modal.status || 'prospect'}>{CLIENT_STATUSES.map(s => <option key={s}>{s}</option>)}</select></label>
        <label>Notes<textarea name="notes" defaultValue={modal.notes || ''}/></label>
        <div className="modalactions"><Button secondary onClick={() => setModal(null)}>Cancel</Button><Button type="submit" disabled={saving}>{saving ? 'Saving...' : 'Save client'}</Button></div>
      </form>
    </Modal>}
  </>;
}

