-- How-to guides GD-9: a tool's guides print as a one-page cheat sheet (/guides/<tool>/print/). A
-- printed sheet is an anonymous print of kind guide_sheet, counted like every print (migration
-- 0098): one A4 sheet into paper_sheets, the item naming the tool only (e.g. lab).

alter type public.print_kind add value 'guide_sheet';
