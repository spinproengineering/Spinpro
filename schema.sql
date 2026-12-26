-- ============================================================
-- SPINPRO ENGINEERING SDN. BHD. — Portal database schema
--
-- Derived from the columns the portal actually reads and writes,
-- NOT from the older schema in SETUP.md (which was inherited and
-- disagreed with the code: po_logs.req_email vs requester_email,
-- staff_claims.staff_email vs claimant_email, supplier_* vs vendor_*).
--
-- Safe to re-run: every statement is idempotent.
-- Run in Supabase -> SQL Editor -> New query -> Run.
-- ============================================================

-- ---------- 1. Tables --------------------------------------

-- Staff directory. settings/ inserts an explicit id (Date.now()),
-- so this is a plain BIGINT, not a BIGSERIAL.
CREATE TABLE IF NOT EXISTS staff (
  id          BIGINT PRIMARY KEY,
  name        TEXT NOT NULL,
  email       TEXT UNIQUE NOT NULL,
  join_date   DATE,
  created_at  TIMESTAMPTZ DEFAULT NOW()
);

-- Purchase Orders (SPN-PO-YYYYMMDD-XX)
CREATE TABLE IF NOT EXISTS po_logs (
  id               BIGSERIAL PRIMARY KEY,
  po_number        TEXT UNIQUE NOT NULL,
  date             DATE,
  category         TEXT,
  supplier_name    TEXT,
  supplier_contact TEXT,
  supplier_tel     TEXT,
  project_ref      TEXT,
  delivery_address TEXT,
  remarks          TEXT,
  items            JSONB DEFAULT '[]'::jsonb,
  total            NUMERIC(12,2),
  status           TEXT DEFAULT 'Pending',
  req_email        TEXT,
  req_name         TEXT,
  approved_by      TEXT,
  approved_at      TIMESTAMPTZ,
  created_at       TIMESTAMPTZ DEFAULT NOW()
);

-- Cash Claims (SPN-CC-YYYYMMDD-XX)
CREATE TABLE IF NOT EXISTS cash_claims (
  id              BIGSERIAL PRIMARY KEY,
  claim_number    TEXT UNIQUE NOT NULL,
  submission_date DATE,
  claimant_name   TEXT,
  claimant_email  TEXT,
  claimant_nric   TEXT,
  claimant_phone  TEXT,
  payable_name    TEXT,
  bank_details    TEXT,
  project         TEXT,
  items           JSONB DEFAULT '[]'::jsonb,
  total_amount    NUMERIC(12,2),
  status          TEXT DEFAULT 'Pending',
  approved_by     TEXT,
  approved_at     TIMESTAMPTZ,
  created_at      TIMESTAMPTZ DEFAULT NOW()
);

-- Staff Claims (SPN-SC-YYYYMMDD-XX).
-- submitted_at is a display string the app builds with
-- toLocaleString('en-GB'), so it is TEXT, not a timestamp.
CREATE TABLE IF NOT EXISTS staff_claims (
  id              BIGSERIAL PRIMARY KEY,
  claim_number    TEXT UNIQUE NOT NULL,
  staff_name      TEXT,
  staff_email     TEXT,
  submission_date DATE,
  submitted_at    TEXT,
  items           JSONB DEFAULT '[]'::jsonb,
  total_amount    NUMERIC(12,2),
  status          TEXT DEFAULT 'Pending',
  approved_by     TEXT,
  approved_at     TIMESTAMPTZ,
  created_at      TIMESTAMPTZ DEFAULT NOW()
);

-- Leave applications (the Leave module calls this table "logs")
CREATE TABLE IF NOT EXISTS logs (
  id            BIGSERIAL PRIMARY KEY,
  email         TEXT NOT NULL,
  name          TEXT,
  leave_type    TEXT NOT NULL,
  duration      TEXT DEFAULT 'full',
  start_date    DATE NOT NULL,
  end_date      DATE NOT NULL,
  days          NUMERIC(4,1),
  reason        TEXT,
  year          INT,
  status        TEXT DEFAULT 'Pending',
  applied_at    TIMESTAMPTZ DEFAULT NOW(),
  approved_by   TEXT,
  approver_note TEXT,
  approved_at   TIMESTAMPTZ
);

-- Projects. Company reference data rather than a per-user submission:
-- everyone signed in can read it, only admins may change it. invoice_pct
-- and payment_pct are completion percentages, so they are integers here
-- rather than the misleading *_status names the same fields carry in the
-- portal this module was modelled on.
CREATE TABLE IF NOT EXISTS project_logs (
  id           BIGSERIAL PRIMARY KEY,
  year         INTEGER,
  project_no   TEXT UNIQUE NOT NULL,
  client_name  TEXT,
  description  TEXT,
  value        NUMERIC(14,2) DEFAULT 0,
  has_po       BOOLEAN DEFAULT FALSE,
  status       TEXT DEFAULT 'ONGOING',
  invoice_pct  INTEGER DEFAULT 0 CHECK (invoice_pct BETWEEN 0 AND 100),
  payment_pct  INTEGER DEFAULT 0 CHECK (payment_pct BETWEEN 0 AND 100),
  remark       TEXT,
  created_by   TEXT,
  created_at   TIMESTAMPTZ DEFAULT NOW()
);

-- Customer database (customers/ and receiptsender/). Column names follow
-- ITAKE's table so the ported modules work unchanged.
CREATE TABLE IF NOT EXISTS customers (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_name  TEXT NOT NULL,
  email_address TEXT NOT NULL,
  address       TEXT,
  pic           TEXT,
  hp            TEXT,
  remark        TEXT,
  created_at    TIMESTAMPTZ DEFAULT NOW()
);

-- Company vehicles (vehicle/). insurance_expiry is TEXT, not DATE: that is how
-- ITAKE's table stores it and the module reads it as a string.
CREATE TABLE IF NOT EXISTS vehicles (
  id                 BIGINT PRIMARY KEY,
  car_model          TEXT,
  plate_number       TEXT NOT NULL,
  year_purchase      TEXT,
  date_purchased     DATE,
  insurance_company  TEXT,
  insurance_cost     NUMERIC(12,2),
  insurance_expiry   TEXT,
  ncd                NUMERIC(5,2),
  road_tax_expiry    DATE,
  road_tax_cost      NUMERIC(12,2),
  pic                TEXT,
  pic_email          TEXT,
  remark             TEXT,
  voc_url            TEXT,
  reminder_sent      BOOLEAN DEFAULT FALSE,
  last_reminder_date TIMESTAMPTZ,
  created_at         TIMESTAMPTZ DEFAULT timezone('utc', now())
);

-- Project cost entries (pcm/). company is kept but always this one company;
-- ITAKE used it to split costs across its group.
CREATE TABLE IF NOT EXISTS project_costs (
  id           BIGSERIAL PRIMARY KEY,
  project_code TEXT,
  project_no   TEXT,
  pv_number    TEXT,
  supplier     TEXT,
  description  TEXT,
  amount       NUMERIC(14,2),
  company      TEXT,
  date         DATE DEFAULT CURRENT_DATE
);

-- Project coordination (coordination/). Five tables, columns taken from
-- ITAKE's live database. The three *_templates / stations tables are reference
-- lists an admin curates; coord_projects and coord_tasks are the working data.
CREATE TABLE IF NOT EXISTS coord_project_templates (
  id         TEXT PRIMARY KEY,
  name       TEXT,
  category   TEXT,
  applicable TEXT,
  active     BOOLEAN DEFAULT TRUE
);

CREATE TABLE IF NOT EXISTS coord_stations (
  id              TEXT PRIMARY KEY,
  name            TEXT,
  category        TEXT,
  default_new     BOOLEAN,
  default_upgrade BOOLEAN,
  active          BOOLEAN DEFAULT TRUE
);

CREATE TABLE IF NOT EXISTS coord_task_templates (
  id               TEXT PRIMARY KEY,
  project_template TEXT,
  branch           TEXT,
  station          TEXT,
  task_name        TEXT,
  deliverable_type TEXT,
  default_required BOOLEAN DEFAULT TRUE,
  default_est_days NUMERIC,
  seq              NUMERIC,
  notes            TEXT,
  active           BOOLEAN DEFAULT TRUE
);

CREATE TABLE IF NOT EXISTS coord_projects (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id  TEXT,
  name        TEXT NOT NULL,
  category    TEXT,
  type        TEXT,
  description TEXT,
  template_id TEXT,
  lead_email  TEXT,
  lead_name   TEXT,
  extra_leads JSONB NOT NULL DEFAULT '[]'::jsonb,
  target_date DATE,
  status      TEXT NOT NULL DEFAULT 'Active',
  created_by  TEXT,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  archived_at TIMESTAMPTZ,
  deleted_at  TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS coord_tasks (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  project_uuid     UUID REFERENCES coord_projects(id) ON DELETE CASCADE,
  title            TEXT NOT NULL,
  description      TEXT,
  branch           TEXT,
  station          TEXT,
  deliverable_type TEXT,
  assignee_email   TEXT,
  assignee_name    TEXT,
  assigned_by      TEXT,
  priority         TEXT NOT NULL DEFAULT 'Medium',
  status           TEXT NOT NULL DEFAULT 'Open',
  required         BOOLEAN DEFAULT TRUE,
  est_days         NUMERIC,
  seq              NUMERIC,
  due_date         DATE,
  drive_link       TEXT,
  lead_notified_at TIMESTAMPTZ,
  completed_at     TIMESTAMPTZ,
  archived_at      TIMESTAMPTZ,
  deleted_at       TIMESTAMPTZ,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Receipt send history (receiptsender/).
CREATE TABLE IF NOT EXISTS receipt_logs (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  issuer        TEXT,
  receipt_no    TEXT,
  customer_name TEXT,
  email_address TEXT,
  status        TEXT,
  sent_at       TIMESTAMPTZ DEFAULT NOW()
);

-- Key/value config. Also the target of the portal keep-alive ping.
CREATE TABLE IF NOT EXISTS settings (
  key   TEXT PRIMARY KEY,
  value TEXT
);
INSERT INTO settings (key, value) VALUES ('portal', 'spinpro')
  ON CONFLICT (key) DO NOTHING;

-- Who may approve and see everything. Add rows here to grant admin;
-- this must stay in step with ADMIN_EMAILS in the HTML files, which
-- only control what the UI shows.
CREATE TABLE IF NOT EXISTS admins (
  email TEXT PRIMARY KEY
);
INSERT INTO admins (email) VALUES ('spinproengineering@gmail.com')
  ON CONFLICT (email) DO NOTHING;

-- ---------- 2. Indexes -------------------------------------

CREATE INDEX IF NOT EXISTS idx_po_req_email  ON po_logs(req_email);
CREATE INDEX IF NOT EXISTS idx_po_status     ON po_logs(status);
CREATE INDEX IF NOT EXISTS idx_cc_email      ON cash_claims(claimant_email);
CREATE INDEX IF NOT EXISTS idx_cc_status     ON cash_claims(status);
CREATE INDEX IF NOT EXISTS idx_sc_email      ON staff_claims(staff_email);
CREATE INDEX IF NOT EXISTS idx_sc_status     ON staff_claims(status);
CREATE INDEX IF NOT EXISTS idx_logs_email    ON logs(email);
CREATE INDEX IF NOT EXISTS idx_logs_year     ON logs(year);
CREATE INDEX IF NOT EXISTS idx_logs_status   ON logs(status);
CREATE INDEX IF NOT EXISTS idx_proj_status   ON project_logs(status);
CREATE INDEX IF NOT EXISTS idx_proj_year     ON project_logs(year);
CREATE INDEX IF NOT EXISTS idx_cust_company ON customers(company_name);
CREATE INDEX IF NOT EXISTS idx_veh_plate    ON vehicles(plate_number);
CREATE INDEX IF NOT EXISTS idx_pc_project  ON project_costs(project_no);
CREATE INDEX IF NOT EXISTS idx_ct_project  ON coord_tasks(project_uuid);
CREATE INDEX IF NOT EXISTS idx_ct_assignee ON coord_tasks(assignee_email);
CREATE INDEX IF NOT EXISTS idx_ct_status   ON coord_tasks(status);
CREATE INDEX IF NOT EXISTS idx_cp_status   ON coord_projects(status);
CREATE INDEX IF NOT EXISTS idx_rl_sent     ON receipt_logs(sent_at);

-- ---------- 3. Helpers -------------------------------------

-- The signed-in user's email, straight from the verified JWT.
CREATE OR REPLACE FUNCTION portal_email() RETURNS TEXT
LANGUAGE sql STABLE AS $$
  SELECT lower(coalesce(auth.jwt() ->> 'email', ''));
$$;

CREATE OR REPLACE FUNCTION is_portal_admin() RETURNS BOOLEAN
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM admins WHERE lower(email) = portal_email());
$$;

-- ---------- 4. Row Level Security --------------------------
-- The repository is PUBLIC and the anon key ships to every browser,
-- so these policies -- not the key -- are what protect the data.

ALTER TABLE staff        ENABLE ROW LEVEL SECURITY;
ALTER TABLE project_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE customers    ENABLE ROW LEVEL SECURITY;
ALTER TABLE vehicles     ENABLE ROW LEVEL SECURITY;
ALTER TABLE project_costs ENABLE ROW LEVEL SECURITY;
ALTER TABLE coord_projects          ENABLE ROW LEVEL SECURITY;
ALTER TABLE coord_tasks             ENABLE ROW LEVEL SECURITY;
ALTER TABLE coord_stations          ENABLE ROW LEVEL SECURITY;
ALTER TABLE coord_project_templates ENABLE ROW LEVEL SECURITY;
ALTER TABLE coord_task_templates    ENABLE ROW LEVEL SECURITY;
ALTER TABLE receipt_logs            ENABLE ROW LEVEL SECURITY;
ALTER TABLE po_logs      ENABLE ROW LEVEL SECURITY;
ALTER TABLE cash_claims  ENABLE ROW LEVEL SECURITY;
ALTER TABLE staff_claims ENABLE ROW LEVEL SECURITY;
ALTER TABLE logs         ENABLE ROW LEVEL SECURITY;
ALTER TABLE settings     ENABLE ROW LEVEL SECURITY;
ALTER TABLE admins       ENABLE ROW LEVEL SECURITY;

-- settings: readable without a session, because index.html pings it
-- before login (keepAlive) and so does the hourly GitHub Action.
-- Keep non-sensitive values only. Writes are admin-only.
DROP POLICY IF EXISTS settings_read   ON settings;
DROP POLICY IF EXISTS settings_write  ON settings;
CREATE POLICY settings_read  ON settings FOR SELECT USING (true);
CREATE POLICY settings_write ON settings FOR ALL
  USING (is_portal_admin()) WITH CHECK (is_portal_admin());

-- admins: a signed-in user may read the list (the UI needs to know
-- whether to show approve buttons); only an admin may change it.
DROP POLICY IF EXISTS admins_read  ON admins;
DROP POLICY IF EXISTS admins_write ON admins;
CREATE POLICY admins_read  ON admins FOR SELECT TO authenticated USING (true);
CREATE POLICY admins_write ON admins FOR ALL
  USING (is_portal_admin()) WITH CHECK (is_portal_admin());

-- staff: every signed-in user reads the directory (Leave and Staff
-- Claim auto-fill from it); only admins may modify it.
DROP POLICY IF EXISTS staff_read  ON staff;
DROP POLICY IF EXISTS staff_write ON staff;
CREATE POLICY staff_read  ON staff FOR SELECT TO authenticated USING (true);
CREATE POLICY staff_write ON staff FOR ALL
  USING (is_portal_admin()) WITH CHECK (is_portal_admin());

-- project_logs: the project register is shared reference data, so every
-- signed-in user reads it -- PO and claim forms name a project, and people
-- need to see which exist. Only admins may add, change or remove one. This
-- is deliberately not the per-submitter shape used by po_logs and the
-- claims: a project is not something an individual files.
DROP POLICY IF EXISTS proj_read  ON project_logs;
DROP POLICY IF EXISTS proj_write ON project_logs;
CREATE POLICY proj_read  ON project_logs FOR SELECT TO authenticated USING (true);
CREATE POLICY proj_write ON project_logs FOR ALL
  USING (is_portal_admin()) WITH CHECK (is_portal_admin());

-- customers and vehicles: shared company records, same shape as staff and
-- project_logs -- any signed-in user reads them, only admins change them.
DROP POLICY IF EXISTS cust_read  ON customers;
DROP POLICY IF EXISTS cust_write ON customers;
CREATE POLICY cust_read  ON customers FOR SELECT TO authenticated USING (true);
CREATE POLICY cust_write ON customers FOR ALL
  USING (is_portal_admin()) WITH CHECK (is_portal_admin());

DROP POLICY IF EXISTS veh_read  ON vehicles;
DROP POLICY IF EXISTS veh_write ON vehicles;
CREATE POLICY veh_read  ON vehicles FOR SELECT TO authenticated USING (true);
CREATE POLICY veh_write ON vehicles FOR ALL
  USING (is_portal_admin()) WITH CHECK (is_portal_admin());

DROP POLICY IF EXISTS pc_read  ON project_costs;
DROP POLICY IF EXISTS pc_write ON project_costs;
CREATE POLICY pc_read  ON project_costs FOR SELECT TO authenticated USING (true);
CREATE POLICY pc_write ON project_costs FOR ALL
  USING (is_portal_admin()) WITH CHECK (is_portal_admin());

-- Coordination. Projects and tasks are shared work, so any signed-in user may
-- read them and update them -- people tick off their own tasks -- while
-- creating and deleting stays with admins. The three reference lists are
-- admin-curated, so they read like staff does.
DROP POLICY IF EXISTS cp_read   ON coord_projects;
DROP POLICY IF EXISTS cp_write  ON coord_projects;
CREATE POLICY cp_read  ON coord_projects FOR SELECT TO authenticated USING (true);
CREATE POLICY cp_write ON coord_projects FOR ALL
  USING (is_portal_admin()) WITH CHECK (is_portal_admin());

DROP POLICY IF EXISTS ct_read   ON coord_tasks;
DROP POLICY IF EXISTS ct_insert ON coord_tasks;
DROP POLICY IF EXISTS ct_update ON coord_tasks;
DROP POLICY IF EXISTS ct_delete ON coord_tasks;
CREATE POLICY ct_read   ON coord_tasks FOR SELECT TO authenticated USING (true);
CREATE POLICY ct_insert ON coord_tasks FOR INSERT TO authenticated
  WITH CHECK (is_portal_admin());
CREATE POLICY ct_update ON coord_tasks FOR UPDATE TO authenticated
  USING (true) WITH CHECK (true);
CREATE POLICY ct_delete ON coord_tasks FOR DELETE TO authenticated
  USING (is_portal_admin());

DROP POLICY IF EXISTS cs_read  ON coord_stations;
DROP POLICY IF EXISTS cs_write ON coord_stations;
CREATE POLICY cs_read  ON coord_stations FOR SELECT TO authenticated USING (true);
CREATE POLICY cs_write ON coord_stations FOR ALL
  USING (is_portal_admin()) WITH CHECK (is_portal_admin());

DROP POLICY IF EXISTS cpt_read  ON coord_project_templates;
DROP POLICY IF EXISTS cpt_write ON coord_project_templates;
CREATE POLICY cpt_read  ON coord_project_templates FOR SELECT TO authenticated USING (true);
CREATE POLICY cpt_write ON coord_project_templates FOR ALL
  USING (is_portal_admin()) WITH CHECK (is_portal_admin());

DROP POLICY IF EXISTS ctt_read  ON coord_task_templates;
DROP POLICY IF EXISTS ctt_write ON coord_task_templates;
CREATE POLICY ctt_read  ON coord_task_templates FOR SELECT TO authenticated USING (true);
CREATE POLICY ctt_write ON coord_task_templates FOR ALL
  USING (is_portal_admin()) WITH CHECK (is_portal_admin());

-- receipt_logs is an audit trail: any signed-in user may read it and add to it
-- as they send, and only an admin may remove an entry.
DROP POLICY IF EXISTS rl_read   ON receipt_logs;
DROP POLICY IF EXISTS rl_insert ON receipt_logs;
DROP POLICY IF EXISTS rl_delete ON receipt_logs;
CREATE POLICY rl_read   ON receipt_logs FOR SELECT TO authenticated USING (true);
CREATE POLICY rl_insert ON receipt_logs FOR INSERT TO authenticated WITH CHECK (true);
CREATE POLICY rl_delete ON receipt_logs FOR DELETE TO authenticated
  USING (is_portal_admin());

-- Purchase Orders: submitters see and file their own; admins see all
-- and are the only ones who may approve or delete.
DROP POLICY IF EXISTS po_select ON po_logs;
DROP POLICY IF EXISTS po_insert ON po_logs;
DROP POLICY IF EXISTS po_update ON po_logs;
DROP POLICY IF EXISTS po_delete ON po_logs;
CREATE POLICY po_select ON po_logs FOR SELECT TO authenticated
  USING (is_portal_admin() OR lower(req_email) = portal_email());
CREATE POLICY po_insert ON po_logs FOR INSERT TO authenticated
  WITH CHECK (is_portal_admin() OR lower(req_email) = portal_email());
CREATE POLICY po_update ON po_logs FOR UPDATE TO authenticated
  USING (is_portal_admin()
         OR (lower(req_email) = portal_email() AND status IN ('Pending','Draft','Rejected')))
  WITH CHECK (is_portal_admin() OR lower(req_email) = portal_email());
CREATE POLICY po_delete ON po_logs FOR DELETE TO authenticated
  USING (is_portal_admin());

-- Cash Claims
DROP POLICY IF EXISTS cc_select ON cash_claims;
DROP POLICY IF EXISTS cc_insert ON cash_claims;
DROP POLICY IF EXISTS cc_update ON cash_claims;
DROP POLICY IF EXISTS cc_delete ON cash_claims;
CREATE POLICY cc_select ON cash_claims FOR SELECT TO authenticated
  USING (is_portal_admin() OR lower(claimant_email) = portal_email());
CREATE POLICY cc_insert ON cash_claims FOR INSERT TO authenticated
  WITH CHECK (is_portal_admin() OR lower(claimant_email) = portal_email());
CREATE POLICY cc_update ON cash_claims FOR UPDATE TO authenticated
  USING (is_portal_admin()
         OR (lower(claimant_email) = portal_email() AND status IN ('Pending','Draft','Rejected')))
  WITH CHECK (is_portal_admin() OR lower(claimant_email) = portal_email());
CREATE POLICY cc_delete ON cash_claims FOR DELETE TO authenticated
  USING (is_portal_admin());

-- Staff Claims
DROP POLICY IF EXISTS sc_select ON staff_claims;
DROP POLICY IF EXISTS sc_insert ON staff_claims;
DROP POLICY IF EXISTS sc_update ON staff_claims;
DROP POLICY IF EXISTS sc_delete ON staff_claims;
CREATE POLICY sc_select ON staff_claims FOR SELECT TO authenticated
  USING (is_portal_admin() OR lower(staff_email) = portal_email());
CREATE POLICY sc_insert ON staff_claims FOR INSERT TO authenticated
  WITH CHECK (is_portal_admin() OR lower(staff_email) = portal_email());
CREATE POLICY sc_update ON staff_claims FOR UPDATE TO authenticated
  USING (is_portal_admin()
         OR (lower(staff_email) = portal_email() AND status IN ('Pending','Draft','Rejected')))
  WITH CHECK (is_portal_admin() OR lower(staff_email) = portal_email());
CREATE POLICY sc_delete ON staff_claims FOR DELETE TO authenticated
  USING (is_portal_admin());

-- Leave
DROP POLICY IF EXISTS leave_select ON logs;
DROP POLICY IF EXISTS leave_insert ON logs;
DROP POLICY IF EXISTS leave_update ON logs;
DROP POLICY IF EXISTS leave_delete ON logs;
-- Everyone signed in can read leave rows: the Calendar tab shows who is
-- away. Narrow this to the admin-or-own pattern above if that is not wanted.
CREATE POLICY leave_select ON logs FOR SELECT TO authenticated USING (true);
CREATE POLICY leave_insert ON logs FOR INSERT TO authenticated
  WITH CHECK (is_portal_admin() OR lower(email) = portal_email());
CREATE POLICY leave_update ON logs FOR UPDATE TO authenticated
  USING (is_portal_admin()
         OR (lower(email) = portal_email() AND status IN ('Pending','Cancelled')))
  WITH CHECK (is_portal_admin() OR lower(email) = portal_email());
CREATE POLICY leave_delete ON logs FOR DELETE TO authenticated
  USING (is_portal_admin());
