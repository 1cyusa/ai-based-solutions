import React, { useEffect, useRef, useState } from 'react';
import {
  Bell, BookOpen, CalendarDays, CreditCard, Headphones, MessageCircle,
  Plug, Search, X,
} from 'lucide-react';
import { supabase } from '../lib/supabase.js';
import { Button, Card, EmptyState, ErrorState, LoadingState, PageHeading } from '../components/ui.jsx';
import { loadClients } from '../lib/database.js';

const CATEGORIES = [
  ['all', 'All categories'],
  ['bookings', 'Bookings'],
  ['conversations', 'Conversations'],
  ['staff', 'Staff'],
  ['knowledge_base', 'Knowledge Base'],
  ['payments', 'Payments'],
  ['integrations', 'Integrations'],
];

const CATEGORY_ICONS = {
  bookings: CalendarDays,
  conversations: MessageCircle,
  staff: Headphones,
  knowledge_base: BookOpen,
  payments: CreditCard,
  integrations: Plug,
};

const DESTINATIONS = {
  Overview: 'Overview',
  Clients: 'Clients',
  'Leads & Sales': 'Leads & Sales',
  'Unified Inbox': 'Unified Inbox',
  Appointments: 'Appointments',
  'Knowledge Base': 'Knowledge Base',
  'Testing Lab': 'Testing Lab',
  'Human Handover': 'Human Handover',
  'AI Integrations': 'AI Integrations',
  'Analytics & Reports': 'Analytics & Reports',
  Payments: 'Payments',
  Settings: 'Settings',
  '/appointments': 'Appointments',
  '/inbox': 'Unified Inbox',
  '/human-handover': 'Human Handover',
  '/knowledge-base': 'Knowledge Base',
  '/payments': 'Payments',
};

function formatDate(value) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? 'Date unavailable' : date.toLocaleString();
}

function categoryLabel(category) {
  return CATEGORIES.find(([value]) => value === category)?.[1] || 'Notification';
}

export default function NotificationsPage({
  clientId,
  onClientChange,
  navigate,
  unreadCount,
  unreadCountError,
  loadUnreadCount,
}) {
  const [clients, setClients] = useState([]);
  const [clientsLoading, setClientsLoading] = useState(true);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [notifications, setNotifications] = useState([]);
  const [totalCount, setTotalCount] = useState(0);
  const [readFilter, setReadFilter] = useState('all');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [search, setSearch] = useState('');
  const [details, setDetails] = useState(null);
  const requestId = useRef(0);
  const activeClientId = useRef(clientId);
  activeClientId.current = clientId;

  useEffect(() => {
    let active = true;
    loadClients()
      .then(({ data, error: clientsError }) => {
        if (!active) return;
        if (clientsError) {
          setError(clientsError.message);
          return;
        }
        const availableClients = data || [];
        setClients(availableClients);
        if (!clientId && availableClients.length === 1) {
          onClientChange(availableClients[0].id);
        }
      })
      .catch((loadError) => {
        if (active) setError(loadError?.message || 'Could not load clients.');
      })
      .finally(() => {
        if (active) setClientsLoading(false);
      });
    return () => { active = false; };
  }, []);

  async function loadNotifications(requestedClientId = activeClientId.current, { background = false } = {}) {
    const currentRequestId = ++requestId.current;
    if (!requestedClientId) {
      setNotifications([]);
      setTotalCount(0);
      if (!background) setLoading(false);
      setError('');
      return { error: null };
    }

    if (!background) setLoading(true);
    setError('');
    try {
      const [listResult, totalResult] = await Promise.all([
        supabase
          .from('notifications')
          .select('id, client_id, title, message, category, target_path, entity_id, source_event_id, is_read, created_at')
          .eq('client_id', requestedClientId)
          .order('created_at', { ascending: false })
          .limit(100),
        supabase
          .from('notifications')
          .select('id', { count: 'exact', head: true })
          .eq('client_id', requestedClientId),
      ]);

      if (currentRequestId !== requestId.current || activeClientId.current !== requestedClientId) {
        return { error: null };
      }
      const queryError = listResult.error || totalResult.error;
      if (queryError) {
        console.error('Failed to load notifications:', queryError);
        setError(queryError.message);
        return { error: queryError };
      }

      setNotifications(listResult.data || []);
      setTotalCount(totalResult.count ?? 0);
      return { error: null };
    } catch (loadError) {
      if (currentRequestId === requestId.current && activeClientId.current === requestedClientId) {
        console.error('Failed to load notifications:', loadError);
        setError(loadError?.message || 'Could not load notifications.');
      }
      return { error: loadError };
    } finally {
      if (currentRequestId === requestId.current && !background) setLoading(false);
    }
  }

  useEffect(() => {
    if (!clientId) {
      loadNotifications('');
      return () => { requestId.current += 1; };
    }
    loadNotifications(clientId);
    loadUnreadCount(clientId);

    const refresh = () => loadNotifications(clientId, { background: true });
    const refreshWhenVisible = () => {
      if (document.visibilityState === 'visible') refresh();
    };
    const intervalId = window.setInterval(refresh, 15000);
    window.addEventListener('focus', refresh);
    document.addEventListener('visibilitychange', refreshWhenVisible);
    return () => {
      requestId.current += 1;
      window.clearInterval(intervalId);
      window.removeEventListener('focus', refresh);
      document.removeEventListener('visibilitychange', refreshWhenVisible);
    };
  }, [clientId]);

  async function refreshAfterUpdate(requestedClientId) {
    const [listResult, countResult] = await Promise.all([
      loadNotifications(requestedClientId),
      loadUnreadCount(requestedClientId),
    ]);
    return !listResult.error && !countResult?.error;
  }

  async function markAsRead(notificationId) {
    if (!clientId) return false;
    const { error: updateError } = await supabase
      .from('notifications')
      .update({ is_read: true })
      .eq('id', notificationId)
      .eq('client_id', clientId)
      .eq('is_read', false);

    if (updateError) {
      console.error('Could not mark notification as read:', updateError);
      setError(updateError.message);
      return false;
    }
    return refreshAfterUpdate(clientId);
  }

  async function markAllAsRead() {
    if (!clientId) return;
    const { error: updateError } = await supabase
      .from('notifications')
      .update({ is_read: true })
      .eq('client_id', clientId)
      .eq('is_read', false);

    if (updateError) {
      console.error('Could not mark all notifications as read:', updateError);
      setError(updateError.message);
      return;
    }
    await refreshAfterUpdate(clientId);
  }

  async function openNotification(notification) {
    const destination = typeof notification.target_path === 'string'
      && Object.prototype.hasOwnProperty.call(DESTINATIONS, notification.target_path)
      ? DESTINATIONS[notification.target_path]
      : null;
    if (destination) {
      if (!notification.is_read) await markAsRead(notification.id);
      navigate(destination);
      return;
    }
    setDetails(notification);
  }

  const visibleNotifications = notifications.filter((notification) => {
    const matchesRead = readFilter === 'all'
      || (readFilter === 'unread' && !notification.is_read)
      || (readFilter === 'read' && notification.is_read);
    const matchesCategory = categoryFilter === 'all' || notification.category === categoryFilter;
    const matchesSearch = `${notification.title || ''} ${notification.message || ''}`
      .toLowerCase()
      .includes(search.toLowerCase());
    return matchesRead && matchesCategory && matchesSearch;
  });
  const readCount = Math.max(totalCount - unreadCount, 0);

  return <>
    <PageHeading
      title="Notifications"
      desc="Review recent activity and updates for the selected client."
      action={unreadCount > 0
        ? <Button secondary onClick={markAllAsRead}>Mark all as read</Button>
        : null}
    />

    <div className="notification-toolbar">
      <label className="notification-client-select">
        Client
        <select value={clientId} onChange={(event) => onClientChange(event.target.value)} disabled={clientsLoading}>
          <option value="">Select client</option>
          {clients.map((client) => (
            <option value={client.id} key={client.id}>{client.business_name}</option>
          ))}
        </select>
      </label>
      <label className="notification-search">
        <Search size={16} />
        <input
          aria-label="Search notifications"
          placeholder="Search title or message..."
          value={search}
          onChange={(event) => setSearch(event.target.value)}
        />
      </label>
    </div>

    {clientId && <>
      <div className="notification-summary">
        <Card><span>Total notifications</span><strong>{totalCount}</strong></Card>
        <Card><span>Unread notifications</span><strong>{unreadCount}</strong></Card>
        <Card><span>Read notifications</span><strong>{readCount}</strong></Card>
      </div>

      {unreadCountError && <ErrorState error={`Unread count could not be refreshed: ${unreadCountError}`} />}
      <div className="notification-filters">
        <div className="notification-filter-group" aria-label="Read status filter">
          {['all', 'unread', 'read'].map((value) => (
            <button
              type="button"
              key={value}
              className={readFilter === value ? 'active' : ''}
              onClick={() => setReadFilter(value)}
            >
              {value[0].toUpperCase() + value.slice(1)}
            </button>
          ))}
        </div>
        <select aria-label="Filter by category" value={categoryFilter} onChange={(event) => setCategoryFilter(event.target.value)}>
          {CATEGORIES.map(([value, label]) => <option value={value} key={value}>{label}</option>)}
        </select>
      </div>

      {loading ? <LoadingState text="Loading notifications..." />
        : error ? <ErrorState error={error} onRetry={() => loadNotifications(clientId)} />
          : visibleNotifications.length ? (
            <div className="notification-list">
              {visibleNotifications.map((notification) => {
                const Icon = CATEGORY_ICONS[notification.category] || Bell;
                return (
                  <article className={`notification-card ${notification.is_read ? 'is-read' : 'is-unread'}`} key={notification.id}>
                    <button className="notification-open" type="button" onClick={() => openNotification(notification)}>
                      <span className="notification-category-icon"><Icon size={18} /></span>
                      <span className="notification-copy">
                        <span className="notification-title">{notification.title}</span>
                        <span className="notification-message">{notification.message}</span>
                        <span className="notification-meta">{categoryLabel(notification.category)} · {formatDate(notification.created_at)}</span>
                      </span>
                      <span className={`notification-status ${notification.is_read ? 'read' : 'unread'}`}>
                        {notification.is_read ? 'Read' : 'Unread'}
                      </span>
                    </button>
                    {!notification.is_read && (
                      <button className="notification-mark-read" type="button" onClick={() => markAsRead(notification.id)}>
                        Mark as read
                      </button>
                    )}
                  </article>
                );
              })}
            </div>
          ) : (
            <Card><EmptyState
              title={notifications.length ? 'No matching notifications' : 'No notifications yet'}
              description={notifications.length
                ? 'Try changing the filters or search terms.'
                : 'Notifications will appear here when activity is recorded.'}
            /></Card>
          )}
    </>}

    {!clientId && !clientsLoading && !error && (
      <Card><EmptyState
        title={clients.length ? 'Select a client' : 'No clients available'}
        description={clients.length
          ? 'Choose a client to view its notifications.'
          : 'No client accounts are available to this authenticated user.'}
      /></Card>
    )}
    {!clientId && !clientsLoading && error && <ErrorState error={error} />}

    {details && (
      <div className="notification-detail-backdrop" role="presentation" onClick={() => setDetails(null)}>
        <section className="notification-detail" role="dialog" aria-modal="true" aria-labelledby="notification-detail-title" onClick={(event) => event.stopPropagation()}>
          <div className="notification-detail-header">
            <div><small>{categoryLabel(details.category)}</small><h2 id="notification-detail-title">{details.title}</h2></div>
            <button type="button" aria-label="Close notification details" onClick={() => setDetails(null)}><X size={18} /></button>
          </div>
          <p>{details.message}</p>
          <small>{formatDate(details.created_at)} · {details.is_read ? 'Read' : 'Unread'}</small>
          <div className="notification-detail-actions">
            {!details.is_read && <Button secondary onClick={async () => {
              const updated = await markAsRead(details.id);
              if (updated) setDetails((current) => current ? { ...current, is_read: true } : null);
            }}>Mark as read</Button>}
            <Button onClick={() => setDetails(null)}>Close</Button>
          </div>
        </section>
      </div>
    )}
  </>;
}
