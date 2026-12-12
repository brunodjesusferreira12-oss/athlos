CREATE SCHEMA auth AUTHORIZATION supabase_auth_admin;
CREATE SCHEMA extensions;
CREATE SCHEMA vault;
CREATE SCHEMA storage AUTHORIZATION supabase_storage_admin;
CREATE SCHEMA realtime AUTHORIZATION supabase_realtime_admin;
CREATE EXTENSION "uuid-ossp" WITH SCHEMA extensions VERSION '1.1';
CREATE EXTENSION pgcrypto WITH SCHEMA extensions VERSION '1.3';
CREATE EXTENSION pg_stat_statements WITH SCHEMA extensions VERSION '1.11';
CREATE EXTENSION supabase_vault WITH SCHEMA vault VERSION '0.3.2';

CREATE TABLE auth.users (
  id uuid PRIMARY KEY,
  user_metadata jsonb NOT NULL
);
ALTER TABLE auth.users OWNER TO supabase_auth_admin;
CREATE SEQUENCE auth.identity_seq;
ALTER SEQUENCE auth.identity_seq OWNER TO supabase_auth_admin;
CREATE TABLE auth.identities (
  id bigint PRIMARY KEY DEFAULT nextval('auth.identity_seq'),
  user_id uuid NOT NULL REFERENCES auth.users(id)
);
ALTER TABLE auth.identities OWNER TO supabase_auth_admin;
ALTER SEQUENCE auth.identity_seq OWNED BY auth.identities.id;
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE
AS $$ SELECT nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
ALTER FUNCTION auth.uid() OWNER TO supabase_auth_admin;
REVOKE ALL ON FUNCTION auth.uid() FROM PUBLIC;
GRANT USAGE ON SCHEMA auth TO authenticated;
GRANT EXECUTE ON FUNCTION auth.uid() TO authenticated;

CREATE TABLE storage.buckets (id text PRIMARY KEY);
ALTER TABLE storage.buckets OWNER TO supabase_storage_admin;
ALTER TABLE storage.buckets ENABLE ROW LEVEL SECURITY;
CREATE TABLE realtime.messages (id bigint PRIMARY KEY);
ALTER TABLE realtime.messages OWNER TO supabase_realtime_admin;
ALTER TABLE realtime.messages ENABLE ROW LEVEL SECURITY;

CREATE TABLE public.weekly_probe (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES auth.users(id),
  label text NOT NULL CHECK (length(label) > 0),
  normalized_label text,
  UNIQUE(user_id,label)
);
ALTER TABLE public.weekly_probe OWNER TO athlos_probe_owner;
ALTER TABLE public.weekly_probe ENABLE ROW LEVEL SECURITY;
CREATE POLICY probe_owned_rows ON public.weekly_probe FOR SELECT TO authenticated
USING (auth.uid() = user_id);
REVOKE ALL ON public.weekly_probe FROM PUBLIC,anon;
GRANT SELECT ON public.weekly_probe TO authenticated;
CREATE FUNCTION public.probe_before_write() RETURNS trigger LANGUAGE plpgsql
AS $$ BEGIN NEW.normalized_label := upper(NEW.label); RETURN NEW; END $$;
ALTER FUNCTION public.probe_before_write() OWNER TO athlos_probe_owner;
REVOKE ALL ON FUNCTION public.probe_before_write() FROM PUBLIC;
CREATE TRIGGER probe_normalize BEFORE INSERT ON public.weekly_probe
FOR EACH ROW EXECUTE FUNCTION public.probe_before_write();
CREATE FUNCTION extensions.probe_ddl_watch() RETURNS event_trigger LANGUAGE plpgsql
AS $$ BEGIN RETURN; END $$;
CREATE EVENT TRIGGER probe_ddl_event ON ddl_command_end
EXECUTE FUNCTION extensions.probe_ddl_watch();
CREATE PUBLICATION probe_publication FOR TABLE public.weekly_probe;

INSERT INTO auth.users VALUES
('10000000-0000-4000-8000-000000000001', '{"fixture":true}'),
('10000000-0000-4000-8000-000000000002', '{"fixture":true}');
INSERT INTO auth.identities(user_id) SELECT id FROM auth.users ORDER BY id;
INSERT INTO public.weekly_probe(user_id,label) VALUES
('10000000-0000-4000-8000-000000000001','first'),
('10000000-0000-4000-8000-000000000002','second');
