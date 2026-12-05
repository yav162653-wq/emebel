\getenv backup_password EMEBEL_BACKUP_PASSWORD
\getenv database_name POSTGRES_DB

SELECT format(
  'CREATE ROLE emebel_backup LOGIN PASSWORD %L NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT',
  :'backup_password'
)
WHERE NOT EXISTS (
  SELECT 1 FROM pg_roles WHERE rolname = 'emebel_backup'
)
\gexec

ALTER ROLE emebel_backup
  LOGIN PASSWORD :'backup_password'
  NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT;

GRANT CONNECT ON DATABASE :"database_name" TO emebel_backup;
GRANT USAGE ON SCHEMA public TO emebel_backup;
GRANT SELECT ON ALL TABLES IN SCHEMA public TO emebel_backup;
GRANT SELECT ON ALL SEQUENCES IN SCHEMA public TO emebel_backup;

ALTER DEFAULT PRIVILEGES FOR ROLE emebel_migrator IN SCHEMA public
  GRANT SELECT ON TABLES TO emebel_backup;
ALTER DEFAULT PRIVILEGES FOR ROLE emebel_migrator IN SCHEMA public
  GRANT SELECT ON SEQUENCES TO emebel_backup;
