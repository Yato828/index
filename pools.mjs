const ALPHABET = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz'

// Only validates address encoding. The all-zero key is the system program.
export function validMint(value) {
  if (typeof value !== 'string' || !/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(value)) return false
  let n = 0n
  for (const c of value) n = n * 58n + BigInt(ALPHABET.indexOf(c))
  return n !== 0n && value.match(/^1*/)[0].length + Math.ceil(n.toString(16).length / 2) === 32
}

export function pumpMint(value){
  return validMint(value)&&value!=='So11111111111111111111111111111111111111112'
}
