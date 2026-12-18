-- Board care BC-4 (step BC-a3): the classroom poster and start/end checklist print from
-- /electronics/look-after-your-board/poster/. A printed copy is an anonymous print of kind
-- care_poster, counted like every print (migration 0098): two sheets (poster and checklist) into
-- paper_sheets, the item naming the topic only.

alter type public.print_kind add value 'care_poster';
