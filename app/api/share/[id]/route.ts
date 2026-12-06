import { NextRequest, NextResponse } from 'next/server'
import { guardRequest } from '@/lib/apiGuard'
import { deleteOwnSharedLink } from '@/lib/sharedReports'

// DELETE /api/share/<id>  →  204
//
// Deletes one of the signed-in user's own share links. Ownership is enforced
// here, server side: the delete only matches a row whose created_by is the
// session's user, so another account's link id answers 404 and deletes
// nothing. Guest links have no owner and can't be deleted this way.
export async function DELETE(_request: NextRequest, ctx: RouteContext<'/api/share/[id]'>) {
  const guard = await guardRequest('share-delete', 120, 3600)
  if ('response' in guard) return guard.response

  const { id } = await ctx.params
  const result = await deleteOwnSharedLink(id, guard.user.id)
  if (result === 'error') return NextResponse.json({ error: 'Could not delete the link. Please try again.' }, { status: 500 })
  if (result === 'not_found') return NextResponse.json({ error: 'Link not found' }, { status: 404 })
  return new NextResponse(null, { status: 204 })
}
