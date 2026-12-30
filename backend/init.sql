\getenv app_password ORBIT_DB_PASSWORD
CREATE ROLE orbit LOGIN PASSWORD :'app_password';
ALTER DATABASE orbit OWNER TO orbit;
