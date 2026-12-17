import React from 'react';
import { AlertCircle, LoaderCircle, SearchX } from 'lucide-react';

export function PageHeading({ title, desc, action }) {
  return <div className="heading"><div><div className="eyebrow">AI BASED SOLUTIONS / WORKSPACE</div><h1>{title}</h1>{desc && <p>{desc}</p>}</div>{action}</div>;
}
export function Button({ children, onClick, secondary = false, type = 'button', disabled = false, icon }) {
  return <button type={type} className={`btn ${secondary ? 'secondary' : ''}`} onClick={onClick} disabled={disabled}>{icon}{children}</button>;
}
export function Card({ children, cls = '' }) { return <section className={`card ${cls}`}>{children}</section>; }
export function LoadingState({ text = 'Loading...' }) {
  return <div className="inline-state"><LoaderCircle className="spin" /> {text}</div>;
}
export function ErrorState({ error, onRetry }) {
  return <div className="inline-state error"><AlertCircle /><span>{typeof error === 'string' ? error : error?.message || 'Could not load data.'}</span>{onRetry && <button className="link" onClick={onRetry}>Retry</button>}</div>;
}
export function EmptyState({ title = 'No records yet', description, action }) {
  return <div className="empty-state"><SearchX /><h3>{title}</h3>{description && <p>{description}</p>}{action}</div>;
}
export function Badge({ children }) {
  const value = String(children || '').toLowerCase();
  const cls = /active|confirmed|published|resolved|converted|paid|completed/.test(value) ? 'good'
    : /pending|new|requested|onboarding|contacted|qualified|human/.test(value) ? 'warn'
    : /paused|lost|cancelled|closed|no_show/.test(value) ? 'purple' : '';
  return <span className={`status ${cls}`}><i />{children || 'Unknown'}</span>;
}
export function Table({ heads, rows, empty }) {
  return <div className="tablewrap"><table><thead><tr>{heads.map(x => <th key={x}>{x}</th>)}</tr></thead>
    <tbody>{rows?.length ? rows : (empty ? <tr><td colSpan={heads.length}>{empty}</td></tr> : null)}</tbody></table></div>;
}
