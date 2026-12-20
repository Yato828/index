import {created} from './history.mjs'
import {assertMainnet} from './fee-evidence.mjs'

// Only the launchpad's single create_v2. Excludes tips, buys, separate
// transfers, later pool costs, extra instructions and priority fee padding.
export async function launchCost(chain,entry){
  await assertMainnet(chain)
  const tx=await chain('getTransaction',[entry.signature,{commitment:'finalized',encoding:'jsonParsed',maxSupportedTransactionVersion:1}])
  if(!tx)throw Object.assign(Error('Launch has not finalized or the receipt is unavailable.'),{code:409})
  const {message,signatures}=tx.transaction
  const payer=message.accountKeys[0]
  const ix=message.instructions[0]
  const {preBalances,postBalances,fee}=tx.meta
  const before=preBalances?.[0],after=postBalances?.[0],amount=before-after
  if(!created(tx,entry.token,entry.slot-1)||tx.slot!==entry.slot||signatures.length!==2||signatures[0]!==entry.signature||
    !payer.signer||payer.pubkey!==entry.creator||!payer.writable||message.instructions.length!==1||
    ix.accounts?.[5]!==entry.creator||!Number.isSafeInteger(before)||!Number.isSafeInteger(after)||
    !Number.isSafeInteger(fee)||fee<=0||fee>20000||amount<fee||amount>50000000)
    throw Object.assign(Error('Only standard, single-instruction launches costing up to 0.05 SOL qualify for reimbursement.'),{code:400})
  return amount
}
