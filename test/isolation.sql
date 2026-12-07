insert into auth.users values ('00000000-0000-0000-0000-00000000000a','a@example.com'), ('00000000-0000-0000-0000-00000000000b','b@example.com');
insert into dealerships (id,name) values ('10000000-0000-0000-0000-00000000000a','A'), ('10000000-0000-0000-0000-00000000000b','B');
insert into members values ('00000000-0000-0000-0000-00000000000a','10000000-0000-0000-0000-00000000000a'), ('00000000-0000-0000-0000-00000000000b','10000000-0000-0000-0000-00000000000b');
insert into cars (id,dealership_id,year,make,model) values ('20000000-0000-0000-0000-00000000000b','10000000-0000-0000-0000-00000000000b',2019,'Kia','Sportage');
insert into leads (dealership_id,kind,source,status,message) values ('10000000-0000-0000-0000-00000000000b','email','x','new','B only');
set role authenticated;
set test.uid = '00000000-0000-0000-0000-00000000000a';
do $$
declare n int;
begin
  select count(*) into n from leads; assert n = 0, 'A can read B leads';
  select count(*) into n from cars; assert n = 0, 'A can read B cars';
  select count(*) into n from dealerships; assert n = 1, 'A sees other dealerships';
  update leads set status = 'done'; get diagnostics n = row_count; assert n = 0, 'A can change B leads';
  begin insert into leads (dealership_id,kind,source,status) values ('10000000-0000-0000-0000-00000000000b','paste','x','new');
    raise exception 'A can add to B'; exception when insufficient_privilege then null; end;
  begin insert into leads (dealership_id,kind,source,status,car_id) values ('10000000-0000-0000-0000-00000000000a','paste','x','new','20000000-0000-0000-0000-00000000000b');
    raise exception 'A can link B car'; exception when foreign_key_violation then null; end;
  insert into leads (dealership_id,kind,source,status) values ('10000000-0000-0000-0000-00000000000a','call','Phone','new');
  begin delete from leads; raise exception 'delete allowed'; exception when insufficient_privilege then null; end;
end $$;
reset role; set role anon;
do $$ begin
  begin perform * from leads; raise exception 'signed-out visitor can read'; exception when insufficient_privilege then null; end;
end $$;
\echo ISOLATION TESTS PASSED
