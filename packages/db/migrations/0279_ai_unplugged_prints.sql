-- AI Unplugged (docs/specs/ai-lab.md AI-22, step AI-f5a): the printable card activities at
-- /ai/unplugged/<id>/. A printed copy is an anonymous print of kind ai_unplugged, counted like
-- every print (migration 0098): its sheets into paper_sheets, the item naming the activity only.

alter type public.print_kind add value 'ai_unplugged';
