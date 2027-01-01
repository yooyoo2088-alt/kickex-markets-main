import { check, id } from './core.js'

// Only the authenticated /agent router sets this scope. Client-provided IDs never select it.
export function agent(req, res, next) {
  check(req.user.agent === true && !req.user.provisioned, 'Agent access required', 403)
  req.agentId = req.user._id
  next()
}

export const referrals = (agentId) => ({ invitedBy: agentId, provisioned: { $ne: true } })
export const managed = (agentId) => ({ ...referrals(agentId), agentAccess: true })

// The transaction already locks the member. A concurrent revocation on either
// account causes a write conflict and MongoDB retries against the current roles.
export async function checkDelegation(db, session, agentId, member, action, ref) {
  if (!agentId) return
  check(
    member.invitedBy === agentId && !member.provisioned && member.agentAccess === true,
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
