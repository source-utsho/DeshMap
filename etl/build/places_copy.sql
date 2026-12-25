-- Development shortcut (BUILD_PLACES=copy): the place tables of the live pub copied into pub_next
-- with their keys and indexes, instead of rebuilding them with etl/places/run.sh (100 s).
create table pub_next.place (like pub.place including all);
insert into pub_next.place select * from pub.place;
create table pub_next.place_alias (like pub.place_alias including all);
insert into pub_next.place_alias select * from pub.place_alias;
create table pub_next.road (like pub.road including all);
insert into pub_next.road select * from pub.road;
alter table pub_next.place add constraint place_parent_fk foreign key (parent_id) references pub_next.place (place_id);
alter table pub_next.place_alias add constraint place_alias_place_fk foreign key (place_id) references pub_next.place (place_id);
alter table pub_next.road add constraint road_district_fk foreign key (district_id) references pub_next.place (place_id);
alter table pub_next.road add constraint road_upazila_fk foreign key (upazila_id) references pub_next.place (place_id);
-- (the same rule as etl/places/build_alias.sql, for a pub built before it: review round 7)
delete from pub_next.place_alias a using pub_next.place p
 where a.source = 'website' and p.place_id = a.place_id and a.alias ~ 'sadar$'
   and p.name_en ~* '\msadar\s+(dakkhin|dakshin|south|uttar|north|purba|east|paschim|west)$';
-- (the Bangla spellings etl/places/build_alias.sql adds: review round 8)
insert into pub_next.place_alias (alias_norm, place_id, alias, lang, source, tier)
select public.dm_norm(x.v), x.id, x.v, 'bn', 'respelling', p.tier
  from (values ('D-17', 'রাঙামাটি'), ('D-10', 'চট্রগ্রাম'), ('DIV-2', 'চট্রগ্রাম'), ('D-37', 'যশোহর')) x(id, v)
  join pub_next.place p on p.place_id = x.id
on conflict do nothing;
-- (card RD1: a pub built before it has neither the code columns nor road_unit; every road in it is
-- one of the file's own, and step 36 derives nothing without road_unit)
alter table pub_next.road add column if not exists code_basis text not null default 'file',
                          add column if not exists code_derived text,
                          add column if not exists unit_district text,
                          add column if not exists unit_upazila text,
                          add column if not exists unit_share numeric(4, 3),
                          add column if not exists code_refused text;
do $$
begin
  if to_regclass('pub.road_unit') is not null then
    create table pub_next.road_unit (like pub.road_unit including all);
    insert into pub_next.road_unit select * from pub.road_unit;
  end if;
end $$;
analyze pub_next.place; analyze pub_next.place_alias; analyze pub_next.road;
