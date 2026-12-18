-- Meet your board MB-6 (step MB-a3): the A5 pinout card prints from
-- /electronics/maps/<board map>/card/. A printed copy is an anonymous print of kind pinout_card,
-- counted like every print (migration 0098): one sheet into paper_sheets, the item naming the map
-- only.

alter type public.print_kind add value 'pinout_card';
