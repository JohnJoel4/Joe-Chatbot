-- Run once per environment as the database owner to create a least-privilege
-- role for the application. Replace the password with a long random value and
-- keep it only in your secret store (for example the hosting provider's
-- environment variables). Never commit the real value.
create role joechatbot_app login password 'CHANGE_ME';
grant usage on schema app to joechatbot_app;
grant select, insert, update, delete on all tables in schema app to joechatbot_app;
grant usage, select on all sequences in schema app to joechatbot_app;
alter default privileges in schema app grant select, insert, update, delete on tables to joechatbot_app;
alter default privileges in schema app grant usage, select on sequences to joechatbot_app;
