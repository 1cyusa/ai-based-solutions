# AI Based Solutions

A standalone React + Vite dashboard foundation for the AI Based Solutions company platform. This is separate from Madras AI Concierge and StayFrame.

## Run locally
1. Install Node.js LTS.
2. Extract this ZIP and open the folder in VS Code.
3. Run `npm install`.
4. Run `npm run dev` and open the local URL Vite prints.

## Supabase
The intended separate project is `xepvjahslpgbutmpudnb` (`https://xepvjahslpgbutmpudnb.supabase.co`).
Copy `.env.example` to `.env.local` and add the project's public anon key. Never put a service-role key in frontend code.

The dashboard currently runs in DEMO MODE. The UI includes sample records and interactive local controls; the modules are not yet connected to live database operations. Before using real customer data, implement and test schema migrations, Auth, row-level security, client-level data isolation, server-side AI/Meta integrations, webhooks, billing and audit logs.

Run `npm run build` to verify a production build.
