--
-- PostgreSQL database dump
--

\restrict gZNJF7AJCtAC0A966OkliWRyc30ZJTTWgHDDiYicsfB2oAZ6IgFD6efDuzl6ZfG

-- Dumped from database version 16.14 (Debian 16.14-1.pgdg13+1)
-- Dumped by pg_dump version 16.14 (Debian 16.14-1.pgdg13+1)

SET statement_timeout = 0;
SET lock_timeout = 0;
SET idle_in_transaction_session_timeout = 0;
SET client_encoding = 'UTF8';
SET standard_conforming_strings = on;
SELECT pg_catalog.set_config('search_path', '', false);
SET check_function_bodies = false;
SET xmloption = content;
SET client_min_messages = warning;
SET row_security = off;

--
-- Name: public; Type: SCHEMA; Schema: -; Owner: -
--

CREATE SCHEMA public;


--
-- Name: SCHEMA public; Type: COMMENT; Schema: -; Owner: -
--

COMMENT ON SCHEMA public IS 'standard public schema';


--
-- Name: product_category; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.product_category AS ENUM (
    'chains',
    'earrings',
    'pendants',
    'rings',
    'bangles',
    'necklaces'
);


--
-- Name: sale_status; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.sale_status AS ENUM (
    'pending',
    'partial',
    'completed'
);


--
-- Name: user_role; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.user_role AS ENUM (
    'owner',
    'manager',
    'worker',
    'customer'
);


SET default_tablespace = '';

SET default_table_access_method = heap;

--
-- Name: audit_logs; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.audit_logs (
    id integer NOT NULL,
    user_id integer,
    user_name text,
    action text NOT NULL,
    entity text NOT NULL,
    entity_id integer,
    details jsonb,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: audit_logs_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.audit_logs_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: audit_logs_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.audit_logs_id_seq OWNED BY public.audit_logs.id;


--
-- Name: customers; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.customers (
    id integer NOT NULL,
    user_id integer,
    name text NOT NULL,
    mobile text NOT NULL,
    address text,
    notes text,
    city text,
    gender text DEFAULT 'unknown'::text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: customers_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.customers_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: customers_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.customers_id_seq OWNED BY public.customers.id;


--
-- Name: historical_bills; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.historical_bills (
    id integer NOT NULL,
    record_id text,
    bill_number text NOT NULL,
    order_id text,
    customer_name text NOT NULL,
    customer_mobile text,
    city text,
    bill_date date,
    year integer,
    item text,
    quantity numeric(10,3),
    weight numeric(10,3),
    gst_amount numeric(12,2),
    final_amount numeric(12,2),
    file_url text,
    file_type text,
    notes text,
    import_source text,
    uploaded_by integer,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    bill_type text DEFAULT 'sales'::text,
    metal_type text DEFAULT 'gold'::text
);


--
-- Name: historical_bills_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.historical_bills_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: historical_bills_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.historical_bills_id_seq OWNED BY public.historical_bills.id;


--
-- Name: payments; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.payments (
    id integer NOT NULL,
    sale_id integer NOT NULL,
    amount numeric(12,2) NOT NULL,
    payment_date date NOT NULL,
    notes text,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: payments_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.payments_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: payments_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.payments_id_seq OWNED BY public.payments.id;


--
-- Name: product_images; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.product_images (
    id integer NOT NULL,
    product_id integer NOT NULL,
    url text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: product_images_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.product_images_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: product_images_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.product_images_id_seq OWNED BY public.product_images.id;


--
-- Name: products; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.products (
    id integer NOT NULL,
    name text NOT NULL,
    category public.product_category NOT NULL,
    weight numeric(10,3) NOT NULL,
    purity text NOT NULL,
    quantity integer DEFAULT 0 NOT NULL,
    notes text,
    metal_type text DEFAULT 'gold'::text,
    barcode text,
    huid text,
    gross_weight text,
    making_charge text DEFAULT '0'::text,
    making_charge_type text DEFAULT 'fixed'::text,
    status text DEFAULT 'in_stock'::text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: products_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.products_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: products_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.products_id_seq OWNED BY public.products.id;


--
-- Name: sale_items; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.sale_items (
    id integer NOT NULL,
    sale_id integer NOT NULL,
    product_id integer NOT NULL,
    pcs integer DEFAULT 1 NOT NULL,
    gross_weight text,
    net_weight text,
    purity text,
    metal_type text DEFAULT 'gold'::text,
    metal_value text,
    making_charge_type text DEFAULT 'fixed'::text,
    making_charge_value text,
    making_charge_amount text,
    taxable_value text,
    gst_amount text,
    line_total text,
    description text,
    huid text,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: sale_items_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.sale_items_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: sale_items_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.sale_items_id_seq OWNED BY public.sale_items.id;


--
-- Name: sales; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.sales (
    id integer NOT NULL,
    customer_id integer NOT NULL,
    product_id integer NOT NULL,
    sale_date date NOT NULL,
    total_amount numeric(12,2) NOT NULL,
    advance_paid numeric(12,2) DEFAULT '0'::numeric NOT NULL,
    remaining_amount numeric(12,2) NOT NULL,
    notes text,
    status public.sale_status DEFAULT 'pending'::public.sale_status NOT NULL,
    payment_method text DEFAULT 'cash'::text,
    metal_rate text,
    metal_value text,
    making_charge_amount text,
    making_charge_type text DEFAULT 'fixed'::text,
    making_charge_value text,
    gst_amount text,
    sold_by integer,
    bill_photo_url text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: sales_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.sales_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: sales_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.sales_id_seq OWNED BY public.sales.id;


--
-- Name: session; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.session (
    sid character varying NOT NULL,
    sess json NOT NULL,
    expire timestamp(6) without time zone NOT NULL
);


--
-- Name: users; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.users (
    id integer NOT NULL,
    name text NOT NULL,
    mobile text NOT NULL,
    pin_hash text NOT NULL,
    role public.user_role DEFAULT 'worker'::public.user_role NOT NULL,
    avatar_url text,
    email text,
    address text,
    notes text,
    joining_date date,
    status text DEFAULT 'active'::text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: users_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.users_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: users_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.users_id_seq OWNED BY public.users.id;


--
-- Name: audit_logs id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.audit_logs ALTER COLUMN id SET DEFAULT nextval('public.audit_logs_id_seq'::regclass);


--
-- Name: customers id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.customers ALTER COLUMN id SET DEFAULT nextval('public.customers_id_seq'::regclass);


--
-- Name: historical_bills id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.historical_bills ALTER COLUMN id SET DEFAULT nextval('public.historical_bills_id_seq'::regclass);


--
-- Name: payments id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.payments ALTER COLUMN id SET DEFAULT nextval('public.payments_id_seq'::regclass);


--
-- Name: product_images id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.product_images ALTER COLUMN id SET DEFAULT nextval('public.product_images_id_seq'::regclass);


--
-- Name: products id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.products ALTER COLUMN id SET DEFAULT nextval('public.products_id_seq'::regclass);


--
-- Name: sale_items id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.sale_items ALTER COLUMN id SET DEFAULT nextval('public.sale_items_id_seq'::regclass);


--
-- Name: sales id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.sales ALTER COLUMN id SET DEFAULT nextval('public.sales_id_seq'::regclass);


--
-- Name: users id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.users ALTER COLUMN id SET DEFAULT nextval('public.users_id_seq'::regclass);


--
-- Name: audit_logs audit_logs_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.audit_logs
    ADD CONSTRAINT audit_logs_pkey PRIMARY KEY (id);


--
-- Name: customers customers_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.customers
    ADD CONSTRAINT customers_pkey PRIMARY KEY (id);


--
-- Name: historical_bills historical_bills_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.historical_bills
    ADD CONSTRAINT historical_bills_pkey PRIMARY KEY (id);


--
-- Name: payments payments_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.payments
    ADD CONSTRAINT payments_pkey PRIMARY KEY (id);


--
-- Name: product_images product_images_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.product_images
    ADD CONSTRAINT product_images_pkey PRIMARY KEY (id);


--
-- Name: products products_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.products
    ADD CONSTRAINT products_pkey PRIMARY KEY (id);


--
-- Name: sale_items sale_items_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.sale_items
    ADD CONSTRAINT sale_items_pkey PRIMARY KEY (id);


--
-- Name: sales sales_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.sales
    ADD CONSTRAINT sales_pkey PRIMARY KEY (id);


--
-- Name: session session_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.session
    ADD CONSTRAINT session_pkey PRIMARY KEY (sid);


--
-- Name: users users_mobile_unique; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.users
    ADD CONSTRAINT users_mobile_unique UNIQUE (mobile);


--
-- Name: users users_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.users
    ADD CONSTRAINT users_pkey PRIMARY KEY (id);


--
-- Name: IDX_session_expire; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_session_expire" ON public.session USING btree (expire);


--
-- Name: payments payments_sale_id_sales_id_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.payments
    ADD CONSTRAINT payments_sale_id_sales_id_fk FOREIGN KEY (sale_id) REFERENCES public.sales(id) ON DELETE CASCADE;


--
-- Name: product_images product_images_product_id_products_id_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.product_images
    ADD CONSTRAINT product_images_product_id_products_id_fk FOREIGN KEY (product_id) REFERENCES public.products(id) ON DELETE CASCADE;


--
-- Name: sale_items sale_items_product_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.sale_items
    ADD CONSTRAINT sale_items_product_id_fkey FOREIGN KEY (product_id) REFERENCES public.products(id);


--
-- Name: sale_items sale_items_sale_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.sale_items
    ADD CONSTRAINT sale_items_sale_id_fkey FOREIGN KEY (sale_id) REFERENCES public.sales(id) ON DELETE CASCADE;


--
-- Name: sales sales_customer_id_customers_id_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.sales
    ADD CONSTRAINT sales_customer_id_customers_id_fk FOREIGN KEY (customer_id) REFERENCES public.customers(id);


--
-- Name: customers customers_user_id_users_id_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.customers
    ADD CONSTRAINT customers_user_id_users_id_fk FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE SET NULL;


--
-- Name: customers_user_id_unique; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX customers_user_id_unique ON public.customers USING btree (user_id) WHERE (user_id IS NOT NULL);


--
-- Name: sales sales_product_id_products_id_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.sales
    ADD CONSTRAINT sales_product_id_products_id_fk FOREIGN KEY (product_id) REFERENCES public.products(id);


--
-- PostgreSQL database dump complete
--

\unrestrict gZNJF7AJCtAC0A966OkliWRyc30ZJTTWgHDDiYicsfB2oAZ6IgFD6efDuzl6ZfG


-- Attendance (matches artifacts/api-server/src/routes/attendance.ts)
CREATE TABLE IF NOT EXISTS public.attendance (
  id SERIAL PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES public.users(id),
  worker_name TEXT NOT NULL,
  date DATE NOT NULL,
  clock_in TIME,
  clock_out TIME,
  created_at TIMESTAMP DEFAULT NOW(),
  UNIQUE(user_id, date)
);

-- Operational purchase management (separate from sales and historical_bills archive).
-- Must run sequentially — purchase_items references purchases.
CREATE TABLE IF NOT EXISTS public.purchases (
  id serial PRIMARY KEY,
  bill_number text NOT NULL,
  purchase_date date NOT NULL,
  supplier_name text NOT NULL,
  supplier_mobile text,
  supplier_address text,
  supplier_city text,
  total_amount numeric(12,2) NOT NULL,
  gst_amount numeric(12,2),
  amount_paid numeric(12,2) NOT NULL DEFAULT 0,
  remaining_amount numeric(12,2) NOT NULL,
  status text NOT NULL DEFAULT 'pending',
  payment_method text DEFAULT 'cash',
  notes text,
  document_url text,
  recorded_by integer,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.purchase_items (
  id serial PRIMARY KEY,
  purchase_id integer NOT NULL REFERENCES public.purchases(id) ON DELETE CASCADE,
  product_id integer NOT NULL REFERENCES public.products(id),
  pcs integer NOT NULL DEFAULT 1,
  gross_weight text,
  net_weight text,
  purity text,
  metal_type text DEFAULT 'gold',
  metal_rate text,
  metal_value text,
  making_charge_type text DEFAULT 'fixed',
  making_charge_value text,
  making_charge_amount text,
  gst_amount text,
  line_total text,
  description text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.purchase_payments (
  id serial PRIMARY KEY,
  purchase_id integer NOT NULL REFERENCES public.purchases(id) ON DELETE CASCADE,
  amount numeric(12,2) NOT NULL,
  payment_date date NOT NULL,
  notes text,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- Staff document uploads (owner-only via /api/users/:id/documents)
CREATE TABLE IF NOT EXISTS public.staff_documents (
  id SERIAL PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  doc_type TEXT NOT NULL DEFAULT 'other',
  doc_name TEXT NOT NULL,
  storage_path TEXT NOT NULL,
  uploaded_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS staff_documents_user_id_idx
  ON public.staff_documents (user_id);

-- LEGACY: Old-gold / seller purchase receipts (separate from operational purchases).
-- Used by /api/purchase-bills and /purchase-bills/new — DO NOT merge with purchases.
-- ASSUMPTIONS (no live DDL existed at introspection time):
--   gross_weight, net_weight use NUMERIC(10,3) to match historical_bills weight columns.
--   metal_rate, metal_value, making_charge_deduction, net_payable use NUMERIC(12,2) because
--   the API/frontend send numeric values and the UI formats net_payable as currency.
--   created_at is included for auditability; the INSERT route does not set it explicitly.
CREATE TABLE IF NOT EXISTS public.purchase_bills (
  id SERIAL PRIMARY KEY,
  bill_number TEXT NOT NULL,
  purchase_date DATE NOT NULL,
  seller_name TEXT NOT NULL,
  seller_mobile TEXT NOT NULL,
  seller_address TEXT,
  seller_city TEXT,
  id_proof_url TEXT,
  metal_type TEXT NOT NULL DEFAULT 'gold',
  item_description TEXT,
  gross_weight NUMERIC(10,3),
  net_weight NUMERIC(10,3),
  purity TEXT,
  metal_rate NUMERIC(12,2),
  metal_value NUMERIC(12,2),
  making_charge_deduction NUMERIC(12,2) NOT NULL DEFAULT 0,
  net_payable NUMERIC(12,2) NOT NULL,
  payment_method TEXT NOT NULL DEFAULT 'cash',
  notes TEXT,
  recorded_by INTEGER,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ---------------------------------------------------------------------------
-- Business reference columns (Stage 2A) — idempotent fresh-setup supplement
-- Canonical: scripts/schema-review/business-reference-stage-2a.sql
-- Also applied on api-server boot via startupSchema.ts steps 105–111.
-- Requires material_stock_lots (created by startupSchema / init scripts if absent here).
-- ---------------------------------------------------------------------------

ALTER TABLE public.products ADD COLUMN IF NOT EXISTS display_code TEXT;

ALTER TABLE public.purchases ADD COLUMN IF NOT EXISTS purchase_number TEXT;

ALTER TABLE public.material_stock_lots ADD COLUMN IF NOT EXISTS lot_code TEXT;

CREATE TABLE IF NOT EXISTS public.business_ref_counters (
  namespace TEXT PRIMARY KEY,
  last_value INTEGER NOT NULL DEFAULT 0,
  CONSTRAINT business_ref_counters_last_value_non_negative CHECK (last_value >= 0)
);

CREATE UNIQUE INDEX IF NOT EXISTS products_display_code_unique
  ON public.products (display_code)
  WHERE display_code IS NOT NULL AND TRIM(display_code) <> '';

CREATE UNIQUE INDEX IF NOT EXISTS purchases_purchase_number_unique
  ON public.purchases (purchase_number)
  WHERE purchase_number IS NOT NULL AND TRIM(purchase_number) <> '';

CREATE UNIQUE INDEX IF NOT EXISTS material_stock_lots_lot_code_unique
  ON public.material_stock_lots (lot_code)
  WHERE lot_code IS NOT NULL AND TRIM(lot_code) <> '';
