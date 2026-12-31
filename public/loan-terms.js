// One flat percentage per full term. Both the browser and server use this schedule.
export const loanRates = Object.freeze({ 7: 7, 15: 12, 30: 20 })
export const loanMin = 100
export const loanMax = 10000

// Match the ledger's eight decimal places without floating-point rounding.
const unit = 100000000n
function decimal(units) {
  const fraction = (units % unit).toString().padStart(8, '0').replace(/0+$/, '')
  return String(units / unit) + (fraction ? '.' + fraction : '')
}

export function loanQuote(value, days) {
  if (!Object.hasOwn(loanRates, days) || !/^\d{1,12}(\.\d{1,8})?$/.test(String(value))) return null
  const [whole, fraction = ''] = String(value).split('.')
  const principal = BigInt(whole) * unit + BigInt(fraction.padEnd(8, '0'))
  if (principal < BigInt(loanMin) * unit || principal > BigInt(loanMax) * unit) return null
  const interestPercent = loanRates[days]
  const interest = (principal * BigInt(interestPercent)) / 100n
  return {
    days: Number(days),
    interestPercent,
    interest: decimal(interest),
    totalRepayment: decimal(principal + interest),
  }
}
