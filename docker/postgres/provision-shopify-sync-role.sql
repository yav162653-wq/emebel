\getenv sync_password EMEBEL_SHOPIFY_SYNC_PASSWORD
\getenv database_name POSTGRES_DB

SELECT format(
  'CREATE ROLE emebel_shopify_sync WITH LOGIN PASSWORD %L NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT',
  :'sync_password'
)
WHERE NOT EXISTS (
  SELECT 1 FROM pg_roles WHERE rolname = 'emebel_shopify_sync'
)
\gexec

ALTER ROLE emebel_shopify_sync
  WITH LOGIN PASSWORD :'sync_password'
  NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT;

SELECT format('REVOKE %I FROM %I', granted_role.rolname, member_role.rolname)
FROM pg_auth_members AS membership
JOIN pg_roles AS granted_role ON granted_role.oid = membership.roleid
JOIN pg_roles AS member_role ON member_role.oid = membership.member
WHERE member_role.rolname = 'emebel_shopify_sync'
\gexec

GRANT CONNECT ON DATABASE :"database_name" TO emebel_shopify_sync;
GRANT USAGE ON SCHEMA public TO emebel_shopify_sync;
REVOKE ALL PRIVILEGES ON ALL TABLES IN SCHEMA public FROM emebel_shopify_sync;
REVOKE ALL PRIVILEGES ON ALL SEQUENCES IN SCHEMA public FROM emebel_shopify_sync;
GRANT SELECT ON TABLE public.products TO emebel_shopify_sync;
