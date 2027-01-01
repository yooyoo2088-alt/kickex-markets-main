import { check, id } from './core.js'

// Only the authenticated /agent router sets this scope. Client-provided IDs never select it.
export function agent(req, res, next) {
  check(req.user.agent === true && !req.user.provisioned, 'Agent access required', 403)
  req.agentId = req.user._id
  next()
}

export const managed = (agentId) => ({
  invitedBy: agentId,
  provisioned: { $ne: true },
})

// The transaction already locks the member. Re-check the staff role under
// a write lock, so revocation and a concurrent decision cannot race.
export async function checkDelegation(db, session, agentId, member, action, ref) {
  if (!agentId) return
  check(
    member.invitedBy === agentId && !member.provisioned && member._id !== agentId,
    'Record unavailable',
    404,
  )
  const actor = await db
    .collection('users')
    .updateOne(
      { _id: agentId, agent: true, provisioned: { $ne: true } },
      { $inc: { revision: 1 } },
      { session },
    )
  check(actor.matchedCount, 'Agent access required', 403)
  await db
    .collection('agentActivity')
    .insertOne(
      { _id: id(), agentId, userId: member._id, action, ref, createdAt: new Date() },
      { session },
    )
}
