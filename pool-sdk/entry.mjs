import bs58 from 'bs58'
import {submit} from '../transaction.mjs'
import './polyfill.js'
import {PublicKey,Connection,Transaction,ComputeBudgetProgram,SystemProgram,TransactionInstruction,TransactionMessage,VersionedTransaction} from '@solana/web3.js'
import {getAssociatedTokenAddressSync as ata,unpackMint,unpackAccount,TOKEN_PROGRAM_ID,TOKEN_2022_PROGRAM_ID,getTransferFeeConfig,createAssociatedTokenAccountIdempotentInstruction,createSyncNativeInstruction,createCloseAccountInstruction} from '@solana/spl-token'
import {Buffer} from 'buffer'

// A single pinned set of Solana helpers shared by treasury and receipt verification.
export const solana=Object.freeze({
  PublicKey,Connection,Transaction,ComputeBudgetProgram,SystemProgram,TransactionInstruction,
  TransactionMessage,VersionedTransaction,Buffer,ata,unpackAccount,unpackMint,getTransferFeeConfig,
  TOKEN_PROGRAM_ID,TOKEN_2022_PROGRAM_ID,createAssociatedTokenAccountIdempotentInstruction,
  createSyncNativeInstruction,createCloseAccountInstruction,
  encodeSignature:bs58.encode,decodeSignature:bs58.decode,
  submitSigned:(conn,tx,expiry,onSent)=>submit(conn,tx,expiry,onSent,bs58.encode)
})
