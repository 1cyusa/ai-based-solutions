import React, { useEffect, useState } from 'react';
import { Plus, Search, Download, MessageCircle, Instagram, Globe2, Headphones, CheckCircle2, ArrowUpRight, Send, Trash2, MoreHorizontal, X } from 'lucide-react';
import { supabase } from '../lib/supabase.js';
import { Badge, Button, Card, EmptyState, ErrorState, LoadingState, PageHeading, Table } from '../components/ui.jsx';
import { loadAppointments, saveAppointment, loadArticles, saveArticle, deleteArticle, loadClients, loadLeads, loadChannelConnections, loadProfile, saveProfile, loadClientSettings, saveClientSetting, loadConversations, updateConversation } from '../lib/database.js';

function Modal({title,onClose,children}){return <div className="backdrop"><div className="modal"><div className="modalhead"><div><small>AI BASED SOLUTIONS</small><h2>{title}</h2></div><button onClick={onClose}><X/></button></div>{children}</div></div>}

const APPOINTMENT_STATUSES=['requested','confirmed','completed','cancelled','no_show'];

export function AppointmentsPage({user,onNotificationCreated}) {
  const initialAppointmentForm={client_id:'',customer_name:'',customer_phone:'',service_id:'',starts_at:'',ends_at:'',notes:''};
  const [rows,setRows]=useState([]),[clients,setClients]=useState([]),[services,setServices]=useState([]);
  const [loading,setLoading]=useState(true),[error,setError]=useState(''),[success,setSuccess]=useState(''),[search,setSearch]=useState(''),[status,setStatus]=useState('All');
  const [showAppointmentForm,setShowAppointmentForm]=useState(false),[saving,setSaving]=useState(false);
  const [editingAppointmentId,setEditingAppointmentId]=useState(null),[appointmentForm,setAppointmentForm]=useState(initialAppointmentForm);
  async function load(){setLoading(true);setError('');const [a,c,s]=await Promise.all([loadAppointments(),loadClients(),supabase.from('services').select('*')]);if(a.error||c.error||s.error)setError((a.error||c.error||s.error).message);else{setRows(a.data||[]);setClients(c.data||[]);setServices(s.data||[]);}setLoading(false);}
  useEffect(()=>{load();},[]);
  function openCreate(){setEditingAppointmentId(null);setAppointmentForm(initialAppointmentForm);setError('');setSuccess('');setShowAppointmentForm(true);}
  function openEdit(row){
    setEditingAppointmentId(row.id);
    setAppointmentForm({
      client_id:row.client_id||'',
      customer_name:row.customer_name||'',
      customer_phone:row.customer_phone||'',
      service_id:row.service_id||'',
      starts_at:row.starts_at?String(row.starts_at).slice(0,16):'',
      ends_at:row.ends_at?String(row.ends_at).slice(0,16):'',
      notes:row.notes||''
    });
    setError('');setSuccess('');setShowAppointmentForm(true);
  }
  async function handleAppointmentSubmit(event){
    event.preventDefault();
    if(!appointmentForm.client_id){setError('Please select a client.');return;}
    if(!String(appointmentForm.customer_name).trim()){setError('Please enter the customer name.');return;}
    if(!appointmentForm.starts_at||!appointmentForm.ends_at){setError('Please select both appointment start and end times.');return;}
    const startDate=new Date(appointmentForm.starts_at),endDate=new Date(appointmentForm.ends_at);
    if(Number.isNaN(startDate.getTime())||Number.isNaN(endDate.getTime())||endDate<=startDate){setError('The appointment end time must be after its start time.');return;}
    setSaving(true);setError('');setSuccess('');
    try{
      const creatingAppointment=!editingAppointmentId;
      const existing=editingAppointmentId?rows.find(r=>r.id===editingAppointmentId):null;
      const payload={
        client_id:appointmentForm.client_id,
        customer_name:String(appointmentForm.customer_name).trim(),
        customer_phone:String(appointmentForm.customer_phone).trim()||null,
        service_id:appointmentForm.service_id||null,
        starts_at:startDate.toISOString(),
        ends_at:endDate.toISOString(),
        notes:String(appointmentForm.notes).trim()||null,
        status:existing?.status||'requested',
        source_channel:existing?.source_channel||'manual',
        assistance_type:existing?.assistance_type||'staff_assisted'
      };
      const result=await saveAppointment(payload,editingAppointmentId||null);
      if(result.error)throw result.error;
      let notificationWarning='';
      if(creatingAppointment){
        if(result.data?.id){
          const {error:notificationError}=await supabase.from('notifications').insert({
            client_id:result.data.client_id,
            title:'New booking created',
            message:`${result.data.customer_name} has a new appointment.`,
            category:'bookings',
            target_path:'Appointments',
            entity_id:String(result.data.id),
            source_event_id:`appointment-created:${result.data.id}`,
          });
          if(notificationError&&notificationError.code!=='23505'){
            console.error('Appointment saved, but its notification could not be created:',notificationError);
            notificationWarning=`The appointment was saved, but its notification could not be created: ${notificationError.message}`;
          }else{
            await onNotificationCreated?.();
          }
        }else{
          notificationWarning='The appointment was saved, but its notification could not be created because no appointment ID was returned.';
          console.error(notificationWarning);
        }
      }
      await load();
      setAppointmentForm(initialAppointmentForm);setEditingAppointmentId(null);setShowAppointmentForm(false);setSuccess('Appointment saved successfully.');
      if(notificationWarning)setError(notificationWarning);
    }catch(err){setError(err?.message||'Could not save appointment.');}finally{setSaving(false);}
  }
  const visible=rows.filter(r=>[r.customer_name,r.customer_phone,r.source_channel,r.status,r.notes].join(' ').toLowerCase().includes(search.toLowerCase())&&(status==='All'||r.status===status));
  return <><PageHeading title="Appointments" desc="Coordinate real client appointments." action={<Button onClick={openCreate} icon={<Plus/>}>New appointment</Button>}/>
  <div className="toolbar"><div className="search"><Search/><input placeholder="Search appointments..." value={search} onChange={e=>setSearch(e.target.value)}/></div><select className="filter-select" value={status} onChange={e=>setStatus(e.target.value)}><option>All</option>{APPOINTMENT_STATUSES.map(s=><option key={s}>{s}</option>)}</select></div>
  {success&&<div className="auth-message">{success}</div>}
  {loading?<LoadingState/>:error?<ErrorState error={error} onRetry={load}/>:<Card><Table heads={['CUSTOMER','CLIENT','SERVICE','START','END','STATUS','']} rows={visible.map(r=><tr key={r.id}><td><b>{r.customer_name||'—'}</b><small>{r.customer_phone||'—'}</small></td><td>{clients.find(c=>c.id===r.client_id)?.business_name||'—'}</td><td>{services.find(s=>s.id===r.service_id)?.name||'—'}</td><td>{r.starts_at?new Date(r.starts_at).toLocaleString():'—'}</td><td>{r.ends_at?new Date(r.ends_at).toLocaleString():'—'}</td><td><Badge>{r.status}</Badge></td><td><button className="iconbtn" onClick={()=>openEdit(r)}><MoreHorizontal/></button></td></tr>)} empty={<EmptyState title="No appointments" description="Create an appointment for an existing client." action={<Button onClick={openCreate}>New appointment</Button>}/>}/></Card>}
  {showAppointmentForm&&<Modal title={editingAppointmentId?'Edit appointment':'New appointment'} onClose={()=>setShowAppointmentForm(false)}><form onSubmit={handleAppointmentSubmit}>
    {error&&<div className="auth-error">{error}</div>}
    <div className="form-group"><label>Client *</label><select value={appointmentForm.client_id} onChange={e=>setAppointmentForm(p=>({...p,client_id:e.target.value,service_id:''}))} required><option value="">Select client</option>{clients.map(c=><option key={c.id} value={c.id}>{c.business_name}</option>)}</select></div>
    <div className="form-group"><label>Customer Name *</label><input type="text" placeholder="Enter customer name" value={appointmentForm.customer_name} onChange={e=>setAppointmentForm(p=>({...p,customer_name:e.target.value}))} required/></div>
    <div className="form-group"><label>Customer Phone</label><input type="tel" placeholder="Enter phone number (optional)" value={appointmentForm.customer_phone} onChange={e=>setAppointmentForm(p=>({...p,customer_phone:e.target.value}))}/></div>
    <div className="form-group"><label>Service</label><select value={appointmentForm.service_id} onChange={e=>setAppointmentForm(p=>({...p,service_id:e.target.value}))}><option value="">No specific service</option>{services.filter(s=>s.client_id===appointmentForm.client_id&&s.active!==false).map(s=><option key={s.id} value={s.id}>{s.name||s.title||s.service_name||'Service'}</option>)}</select></div>
    <div className="form-row"><div className="form-group"><label>Start *</label><input type="datetime-local" value={appointmentForm.starts_at} onChange={e=>setAppointmentForm(p=>({...p,starts_at:e.target.value}))} required/></div><div className="form-group"><label>End *</label><input type="datetime-local" value={appointmentForm.ends_at} onChange={e=>setAppointmentForm(p=>({...p,ends_at:e.target.value}))} required/></div></div>
    <div className="form-group"><label>Notes</label><textarea rows={3} placeholder="Additional information (optional)" value={appointmentForm.notes} onChange={e=>setAppointmentForm(p=>({...p,notes:e.target.value}))}/></div>
    <div className="modalactions"><Button secondary onClick={()=>setShowAppointmentForm(false)}>Cancel</Button><Button type="submit" disabled={saving}>{saving?'Saving...':'Save Appointment'}</Button></div>
  </form></Modal>}
  </>;
}

export function TestingLab() {
  const [clients,setClients]=useState([]),[selectedClientId,setSelectedClientId]=useState(''),[articles,setArticles]=useState([]),[inputMessage,setInputMessage]=useState('');
  const [messages,setMessages]=useState([]),[sending,setSending]=useState(false),[error,setError]=useState(''),[articlesLoading,setArticlesLoading]=useState(false);
  useEffect(()=>{loadClients().then(r=>{if(r.error)setError(r.error.message);else setClients(r.data||[]);}).catch(e=>setError(e.message));},[]);
  useEffect(()=>{
    let active=true;
    setMessages([]);setError('');setArticles([]);
    if(!selectedClientId){setArticlesLoading(false);return()=>{active=false;};}
    setArticlesLoading(true);
    supabase.from('knowledge_articles').select('client_id,title,content,category,language,status').eq('client_id',selectedClientId).eq('status','published')
      .then(r=>{if(!active)return;if(r.error)setError(r.error.message);else setArticles(r.data||[]);})
      .finally(()=>{if(active)setArticlesLoading(false);});
    return()=>{active=false;};
  },[selectedClientId]);
  async function handleSendMessage(event){
    event?.preventDefault();
    if(sending)return;
    const text=String(inputMessage||'').trim();
    if(!text){setError('Enter a message before sending.');return;}
    if(!selectedClientId){setError('Please select a client first.');return;}
    if(articlesLoading){setError('Published Knowledge Base entries are still loading.');return;}
    if(!articles.length){setError('This client has no published Knowledge Base entries.');return;}
    setMessages(prev=>[...prev,{id:crypto.randomUUID(),role:'user',content:text}]);
    setInputMessage('');setSending(true);setError('');
    try{
      const sessionResponse=await supabase.auth.getSession();
      if(sessionResponse.error||!sessionResponse.data.session){throw new Error('Your session has expired. Sign in again before testing AI responses.');}
      const { data, error } = await supabase.functions.invoke('knowledge-answer', {
        body: {
          client_id: selectedClientId,
          message: text,
          language: 'auto'
        }
      });
      if(error){
        let detail='';
        if(error.context&&typeof error.context.clone==='function'){
          try{
            const responseBody=await error.context.clone().json();
            detail=typeof responseBody?.error==='string'&&responseBody.error.trim()?responseBody.error:'';
          }catch{}
        }
        throw new Error(detail||error.message||'The Knowledge Base request failed.');
      }
      if(typeof data?.reply!=='string'||!data.reply.trim())throw new Error('Knowledge Base response service returned an empty answer.');
      setMessages(prev=>[...prev,{id:crypto.randomUUID(),role:'assistant',content:data.reply,matched:data.matched===true,matchedQuestion:typeof data.matched_question==='string'?data.matched_question:null}]);
    }catch(e){
      console.error('Testing Lab error:',e);
      setError(e instanceof Error?e.message:String(e||'Unable to contact the AI service.'));
    }finally{
      setSending(false);
    }
  }
  const client=clients.find(c=>c.id===selectedClientId);
  return <><PageHeading title="Testing Lab" desc="Test AI responses using the selected client's published knowledge."/>
  <div className="testing-layout"><Card><label>Client<select value={selectedClientId} onChange={e=>setSelectedClientId(e.target.value)}><option value="">Select client</option>{clients.map(c=><option value={c.id} key={c.id}>{c.business_name}</option>)}</select></label>{client&&<div className="selected-client"><b>{client.business_name}</b><small>{client.business_type||'Industry not set'} · {[client.city,client.country].filter(Boolean).join(', ')}</small><small>{articlesLoading?'Loading published entries...':`${articles.length} published entries available`}</small>{!articlesLoading&&!articles.length&&<div className="notice">This client has no published Knowledge Base entries. Add and publish an entry before testing responses.</div>}</div>}<div className="modalactions"><Button secondary onClick={()=>{setMessages([]);setError('');}}>Reset Conversation</Button></div></Card>
  <Card cls="test-chat"><div className="chatbody test-history">{messages.length?messages.map(m=><div className={'bubble '+(m.role==='assistant'?'':'outgoing')} key={m.id}>{m.role==='assistant'&&<small>{m.matched?`Published Knowledge Base match: ${m.matchedQuestion||'Answer found'}`:'No Knowledge Base match · Staff assistance needed'}</small>}{m.content}</div>):<EmptyState title="No test messages" description="Select a client and ask a question covered by its published Knowledge Base."/>}{sending&&<LoadingState text="Checking published Knowledge Base..."/>}</div>{error&&<ErrorState error={error}/>}<form onSubmit={handleSendMessage} className="reply"><textarea value={inputMessage} onChange={e=>setInputMessage(e.target.value)} onKeyDown={e=>{if(e.key==='Enter'&&!e.shiftKey){e.preventDefault();handleSendMessage(e);}}} placeholder="Ask a question..." disabled={sending||articlesLoading||!articles.length}/><button type="submit" disabled={sending||articlesLoading||!articles.length||!inputMessage.trim()}>{sending?'Checking...':<Send/>}</button></form></Card></div></>;
}

export function HumanHandover({navigate}) {
  const [rows,setRows]=useState([]),[clients,setClients]=useState([]),[loading,setLoading]=useState(true),[error,setError]=useState(''),[success,setSuccess]=useState(''),[takingOver,setTakingOver]=useState(false);
  async function load(){setLoading(true);setError('');const [conversationResponse,clientResponse]=await Promise.all([loadConversations(),loadClients()]);if(conversationResponse.error){setError(conversationResponse.error.message);setLoading(false);return;}if(clientResponse.error){setError(clientResponse.error.message);setLoading(false);return;}setClients(clientResponse.data||[]);setRows((conversationResponse.data||[]).filter(c=>['ai_assisted','staff_assisted','unassigned'].includes(c.assistance_type)&&c.status!=='resolved'));setLoading(false);}
  useEffect(()=>{load();},[]);
  async function handleTakeOver(conversation){
    if(!conversation?.id||takingOver)return;
    setTakingOver(true);setError('');setSuccess('');
    try{
      const {data:authData,error:authError}=await supabase.auth.getUser();
      if(authError||!authData?.user)throw new Error('Your session has expired. Please sign in again.');
      const {data,error:updateError}=await supabase.from('conversations').update({assistance_type:'staff_assisted',assigned_to:authData.user.id,status:'open'}).eq('id',conversation.id).select().single();
      if(updateError)throw updateError;
      setRows(prev=>prev.map(item=>item.id===conversation.id?data:item));
      setSuccess('Conversation successfully assigned to staff.');
    }catch(err){console.error('Human handover error:',err);setError(err?.message||'Unable to take over this conversation.');}finally{setTakingOver(false);}
  }
  async function resolveConversation(conversation){
    const {error}=await updateConversation(conversation.id,{status:'resolved'});
    if(error)setError(error.message);else{setRows(prev=>prev.filter(r=>r.id!==conversation.id));setSuccess('Conversation resolved successfully.');}
  }
  return <><PageHeading title="Human Handover" desc="Conversations that need staff attention."/>
  {success&&<div className="auth-message">{success}</div>}
  {loading?<LoadingState/>:error?<ErrorState error={error} onRetry={load}/>:rows.length?<Card><Table heads={['CONTACT','PHONE','CLIENT','CHANNEL','STATUS','ASSISTANCE','']} rows={rows.map(r=><tr key={r.id}><td><b>{r.contact_name||'Unknown contact'}</b></td><td>{r.contact_phone||'—'}</td><td>{clients.find(c=>c.id===r.client_id)?.business_name||'—'}</td><td>{r.channel||'—'}</td><td><Badge>{r.status}</Badge></td><td><Badge>{r.assistance_type}</Badge></td><td><Button secondary onClick={()=>navigate('Unified Inbox')}>Open</Button><button type="button" className="btn" onClick={()=>handleTakeOver(r)} disabled={takingOver||r.assistance_type==='staff_assisted'}>{r.assistance_type==='staff_assisted'?'Assigned to Staff':takingOver?'Taking Over...':'Take Over'}</button><button type="button" className="iconbtn" onClick={()=>resolveConversation(r)}><CheckCircle2/></button></td></tr>)}/></Card>:<Card><EmptyState title="No pending handovers" description="There are currently no conversations waiting for human attention."/></Card>}</>;
}

export function KnowledgeBase({user}) {
  const [rows,setRows]=useState([]),[clients,setClients]=useState([]),[loading,setLoading]=useState(true),[error,setError]=useState('');
  const [search,setSearch]=useState(''),[client,setClient]=useState(''),[modal,setModal]=useState(null),[saving,setSaving]=useState(false),[success,setSuccess]=useState(''),[formKey,setFormKey]=useState(0);
  async function load(){setLoading(true);setError('');const [a,c]=await Promise.all([loadArticles(),loadClients()]);if(a.error||c.error){setError((a.error||c.error).message);setLoading(false);return;}setRows(a.data||[]);setClients(c.data||[]);setLoading(false);}
  useEffect(()=>{load();},[]);
  async function save(e,addAnother=false){
    e.preventDefault();setSaving(true);setError('');setSuccess('');
    const form=e.currentTarget.tagName==='FORM'?e.currentTarget:e.currentTarget.form;
    const values=Object.fromEntries(new FormData(form).entries());
    if(!values.client_id||!values.title?.trim()||!values.content?.trim()){setError('Client, question and answer are required.');setSaving(false);return;}
    const payload={client_id:values.client_id,title:values.title.trim(),content:values.content.trim(),category:values.category||null,language:values.language||'en',status:modal.id?(values.status||modal.status):'published'};
    if(!modal.id)payload.created_by=user?.id;
    try{
      const {error}=await saveArticle(payload,modal.id);
      if(error)throw error;
      await load();
      setSuccess(modal.id?'Knowledge Base entry updated.':'Knowledge Base entry published.');
      if(addAnother&&!modal.id){
        setModal({client_id:payload.client_id,category:payload.category||'',language:payload.language});
        setFormKey(key=>key+1);
      }else setModal(null);
    }catch(err){setError(err?.message||'Could not save Knowledge Base entry.');}
    finally{setSaving(false);}
  }
  async function remove(r){if(!window.confirm(`Delete "${r.title}"? This cannot be undone.`))return;const {error}=await deleteArticle(r.id);if(error)setError(error.message);else await load();}
  const visible=rows.filter(r=>(!client||r.client_id===client)&&[r.title,r.content,r.category,r.status,r.language].join(' ').toLowerCase().includes(search.toLowerCase()));
  return <><PageHeading title="Knowledge Base" desc="Create and maintain client question-and-answer entries." action={<Button onClick={()=>{setError('');setSuccess('');setModal({});}} icon={<Plus/>}>Add entry</Button>}/>
  <div className="toolbar"><div className="search"><Search/><input placeholder="Search articles..." value={search} onChange={e=>setSearch(e.target.value)}/></div><select className="filter-select" value={client} onChange={e=>setClient(e.target.value)}><option value="">All clients</option>{clients.map(c=><option value={c.id} key={c.id}>{c.business_name}</option>)}</select></div>
  {success&&<div className="auth-message">{success}</div>}
  {loading?<LoadingState/>:error?<ErrorState error={error} onRetry={load}/>:<Card><Table heads={['QUESTION','APPROVED ANSWER','CATEGORY','LANGUAGE','STATUS','']} rows={visible.map(r=><tr key={r.id}><td>{r.title}</td><td>{r.content}</td><td>{r.category||'—'}</td><td>{({en:'English',rw:'Kinyarwanda',fr:'French'})[r.language]||r.language||'—'}</td><td><Badge>{r.status}</Badge></td><td><button className="iconbtn" onClick={()=>{setError('');setSuccess('');setModal(r);}}><MoreHorizontal/></button><button className="iconbtn danger" onClick={()=>remove(r)}><Trash2/></button></td></tr>)} empty={<EmptyState title="No knowledge articles" description="Add the first question and answer for a client." action={<Button onClick={()=>setModal({})}>Add entry</Button>}/>}/></Card>}
  {modal&&<Modal title={modal.id?'Edit Knowledge Base entry':'Add Knowledge Base entry'} onClose={()=>setModal(null)}><form key={formKey} onSubmit={e=>save(e,false)}>{error&&<div className="auth-error">{error}</div>}<label>Client *<select name="client_id" defaultValue={modal.client_id||''} required><option value="">Select client</option>{clients.map(c=><option value={c.id} key={c.id}>{c.business_name}</option>)}</select></label><label>Question *<input name="title" placeholder="Enter the customer's question" defaultValue={modal.title||''} required/></label><label>Answer *<textarea name="content" rows={7} placeholder="Enter the approved answer" defaultValue={modal.content||''} required/></label><label>Category<input name="category" placeholder="Optional" defaultValue={modal.category||''}/></label><label>Language<select name="language" defaultValue={modal.language||'en'}><option value="en">English</option><option value="rw">Kinyarwanda</option><option value="fr">French</option></select></label>{modal.id&&<label>Status<select name="status" defaultValue={modal.status||'published'}><option value="published">Published</option><option value="draft">Draft</option><option value="archived">Archived</option></select></label>}<div className="modalactions"><Button secondary onClick={()=>setModal(null)}>Cancel</Button><Button type="submit" disabled={saving}>{saving?'Saving...':'Save Entry'}</Button>{!modal.id&&<Button type="button" disabled={saving} onClick={e=>save(e,true)}>{saving?'Saving...':'Save & Add Another'}</Button>}</div></form></Modal>}
  </>;
}

export function IntegrationsPage() {
  const [connections,setConnections]=useState([]),[loading,setLoading]=useState(true),[error,setError]=useState('');
  async function load(){setLoading(true);setError('');const res=await loadChannelConnections();if(res.error)setError(res.error.message);else setConnections(res.data||[]);setLoading(false);}
  useEffect(()=>{load();},[]);
  const status=(key)=>{const rows=connections.filter(c=>String(c.channel||'').toLowerCase().includes(key));return rows.length?rows.map(r=>r.connection_status||'unconfigured').join(', '):'Not configured';};
  return <><PageHeading title="AI Integrations" desc="Channel connection status and customer response configuration."/>
  <Card><h3>Customer response engine</h3><p>Customer answers are matched against each client's published Knowledge Base. Unmatched questions require human assistance; no external language model is used.</p></Card>
  {loading?<LoadingState/>:error?<ErrorState error={error} onRetry={load}/>:<div className="services">
  {[ [MessageCircle,'WhatsApp Business','whatsapp','WhatsApp Business channel connection.'],[Instagram,'Instagram Messaging','instagram','Instagram connection status; sending support depends on configured backend.'],[Globe2,'Facebook Messenger','messenger','Messenger connection status; sending support depends on configured backend.'] ].map(([Icon,name,key,description])=>{const value=status(key);const connected=value.toLowerCase().split(',').every(item=>item.trim()==='connected');return <Card key={name}><span className="serviceicon"><Icon/></span><h3>{name}</h3><p>{description}</p><Badge>{connected?'Connected':value}</Badge></Card>;})}
  </div>}</>;
}

export function AnalyticsPage() {
  const [range,setRange]=useState('30'),[state,setState]=useState({loading:true,error:'',data:{}}),[rows,setRows]=useState([]);
  async function load(){setState(s=>({...s,loading:true,error:''}));try{const since=new Date();since.setDate(since.getDate()-Number(range));const [c,l,a,v]=await Promise.all([supabase.from('clients').select('*'),supabase.from('leads').select('*'),supabase.from('appointments').select('*'),supabase.from('conversations').select('*').gte('created_at',since.toISOString())]);const errors=[c.error,l.error,a.error,v.error].filter(Boolean);if(errors.length)throw errors[0];const conversations=v.data||[];const volume=conversations.reduce((acc,r)=>{const d=r.created_at?.slice(0,10);if(d)acc[d]=(acc[d]||0)+1;return acc;},{});setRows(Object.entries(volume).map(([date,count])=>({date,count})));setState({loading:false,error:'',data:{'Total clients':(c.data||[]).length,'Active clients':(c.data||[]).filter(r=>r.status==='active').length,'Total conversations':conversations.length,'Open conversations':conversations.filter(r=>r.status!=='resolved').length,'Total appointments':(a.data||[]).length,'Confirmed appointments':(a.data||[]).filter(r=>r.status==='confirmed').length,'Total leads':(l.data||[]).length,'Converted leads':(l.data||[]).filter(r=>r.status==='converted').length}});}catch(e){setState(s=>({...s,loading:false,error:e.message}));}}
  useEffect(()=>{load();},[range]);
  function csv(){const data=[['Metric','Value'],...Object.entries(state.data).map(([k,v])=>[k,v]),[],['Date','Conversation count'],...rows.map(r=>[r.date,r.count])];const blob=new Blob([data.map(r=>r.map(v=>`"${String(v??'').replaceAll('"','""')}"`).join(',')).join('\n')],{type:'text/csv'});const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download='ai-based-solutions-report.csv';a.click();URL.revokeObjectURL(a.href);}
  if(state.loading)return <LoadingState text="Calculating live report..."/>;
  return <><PageHeading title="Analytics & Reports" desc="Available metrics calculated from Supabase records." action={<Button secondary onClick={csv} icon={<Download/>}>Export CSV</Button>}/><div className="toolbar"><select className="filter-select" value={range} onChange={e=>setRange(e.target.value)}><option value="7">Last 7 days</option><option value="30">Last 30 days</option><option value="90">Last 90 days</option></select></div>{state.error?<ErrorState error={state.error} onRetry={load}/>:<><div className="kpis">{Object.entries(state.data).map(([k,v])=><Card cls="kpi" key={k}><div className="klabel">{k}</div><strong>{v}</strong></Card>)}</div><Card><div className="cardhead"><div><h3>Conversation volume</h3><p>Selected date range</p></div></div>{rows.length?<Table heads={['DATE','CONVERSATIONS']} rows={rows.map(r=><tr key={r.date}><td>{r.date}</td><td><b>{r.count}</b></td></tr>)}/>:<EmptyState title="No conversation data" description="No conversations were found in the selected date range."/>}</Card></>}</>;
}

export function PaymentsPage() {
  const [state,setState]=useState({loading:true,rows:[],error:''});
  async function load(){setState(s=>({...s,loading:true,error:''}));const r=await supabase.from('payments').select('*').order('created_at',{ascending:false});if(r.error&&r.error.code==='42P01')setState({loading:false,rows:[],error:'Payment tracking has not been configured: no supported payments ledger exists.'});else if(r.error){setState({loading:false,rows:[],error:`Could not load payments: ${r.error.message}`});}else setState({loading:false,rows:r.data||[],error:''});}
  useEffect(()=>{load();},[]);
  if(state.loading)return <LoadingState text="Loading payments..."/>;
  return <><PageHeading title="Payments" desc="Payment records from the configured ledger."/><Card>{state.error?<EmptyState title="Payment tracking unavailable" description={state.error}/>:state.rows.length?<Table heads={Object.keys(state.rows[0]).slice(0,8)} rows={state.rows.map(r=><tr key={r.id}>{Object.keys(state.rows[0]).slice(0,8).map(k=><td key={k}>{typeof r[k]==='object'?JSON.stringify(r[k]):String(r[k]??'—')}</td>)}</tr>)}/>:<EmptyState title="No payment records" description="No payments have been recorded."/>}</Card></>;
}

export function SettingsPage({user}) {
  const [profile,setProfile]=useState(null),[setting,setSetting]=useState(null),[loading,setLoading]=useState(true),[error,setError]=useState(''),[saving,setSaving]=useState(false);
  async function load(){setLoading(true);setError('');try{const [p,s]=await Promise.all([loadProfile(user),loadClientSettings()]);setProfile(p);if(s.error)setError(s.error.message);else setSetting(s.data||null);}catch(e){setError(e.message);}setLoading(false);}
  useEffect(()=>{if(user)load();},[user?.id]);
  async function save(e){e.preventDefault();setSaving(true);setError('');if(!setting?.client_id){setError('No existing client settings record is available to update.');setSaving(false);return;}const f=new FormData(e.currentTarget);const profilePayload={full_name:f.get('full_name')||null};const settingPayload={default_language:f.get('default_language')||'en',business_timezone:f.get('timezone')||'Africa/Kigali',human_handover_enabled:f.has('human_handover_enabled'),ai_enabled:f.has('ai_enabled')};const p=await saveProfile(profilePayload,user.id);if(p.error){setError(p.error.message);setSaving(false);return;}const s=await saveClientSetting(settingPayload,setting.client_id);if(s.error)setError(s.error.message);else await load();setSaving(false);}
  if(loading)return <LoadingState text="Loading settings..."/>;
  return <><PageHeading title="Settings" desc="Manage your authenticated profile and workspace preferences."/>
  {error&&<ErrorState error={error}/>}<Card><form onSubmit={save}><div className="form-grid"><label>Full name<input name="full_name" defaultValue={profile?.full_name||profile?.name||profile?.display_name||''}/></label></div><label>Email<input value={user?.email||''} disabled/></label><label>Default language<select name="default_language" defaultValue={setting?.default_language||'en'}><option value="en">English</option><option value="rw">Kinyarwanda</option><option value="fr">French</option></select></label><label>Timezone<input name="timezone" defaultValue={setting?.business_timezone||'Africa/Kigali'}/></label><label className="check-label"><input type="checkbox" name="human_handover_enabled" defaultChecked={setting?.human_handover_enabled!==false}/> Enable human handover</label><label className="check-label"><input type="checkbox" name="ai_enabled" defaultChecked={setting?.ai_enabled!==false}/> Enable AI assistance</label><div className="modalactions"><Button type="submit" disabled={saving}>{saving?'Saving...':'Save settings'}</Button></div></form></Card></>;
}
