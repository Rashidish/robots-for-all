// Shop → Orders → hand-off CSV (kit store KS-c1, KS-5): one batch's kit lines with the partner's
// SKU and the delivery address, for the fulfilment partner. Shop managers and owners only; each
// download is in the audit log (shop_handoff_rows), and the file is never cached.
import type { APIRoute } from 'astro';
import { type HandoffRow, handoffCsv } from '../../../lib/kits';
import { canManageShop } from '../../../lib/roles';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

export const GET: APIRoute = async ({ locals, url }) => {
  if (!canManageShop(locals.roles)) return new Response('Not allowed.', { status: 403 });
  const id = url.searchParams.get('id') ?? '';
  if (!UUID.test(id)) return new Response('Which hand-off?', { status: 400 });
  const { data, error } = await locals.supabase.rpc('shop_handoff_rows', { p_id: id });
  if (error) return new Response(error.message, { status: 400 });
  return new Response(handoffCsv((data ?? []) as HandoffRow[]), {
    headers: {
      'content-type': 'text/csv; charset=utf-8',
      'content-disposition': `attachment; filename="robots-for-all-handoff-${id.slice(0, 8)}.csv"`,
      'cache-control': 'no-store'
    }
  });
};
