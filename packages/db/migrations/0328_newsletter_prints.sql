-- The Build's Booklet to print (docs/specs/the-build.md TB-13, step TB-e): a printed issue is an
-- anonymous print of kind newsletter, counted like every print (migration 0098): its A4 sheets
-- into paper_sheets (2 for the folded booklet), the item naming the issue and edition only
-- ("the-build-2027-02-learners"). Nothing about the reader.

alter type public.print_kind add value 'newsletter';
