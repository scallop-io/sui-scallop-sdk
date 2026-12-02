import { describe, it, expect } from 'vitest';
// `Transaction` comes from sui-kit so it is the exact class `SuiTxBlock` extends,
// even when a linked sui-kit resolves its own copy of @mysten/sui.
import { SuiTxBlock, Transaction } from '@scallop-io/sui-kit';
import { newScallopTxBlock } from 'src/txBuilders/index.js';
import { newSCoinTxBlock } from 'src/txBuilders/sCoin/index.js';
import { newSpoolTxBlock } from 'src/txBuilders/spool/index.js';

// `Transaction` (sui-kit v3 `SuiTxBlock` extends it) keeps its state in `#private`
// fields. The SDK wraps every tx block in nested Proxies, so these tests use the
// real `SuiTxBlock` — fakes cannot catch a method running with a Proxy as `this`.

const SENDER = `0x${'1'.repeat(64)}`;
const TARGET = '0x2::coin::zero';

const makeBuilder = () =>
  ({
    address: { get: (path: string) => path },
    moveCall: () => undefined,
    utils: { logger: { warn: () => {}, error: () => {}, info: () => {} } },
    constants: { coinTypes: {}, whitelist: { lending: [] } },
    query: { repos: {} },
    suiKit: {},
    sponsoredFeeds: [],
    walletAddress: SENDER,
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
  }) as any;

describe('composed ScallopTxBlock keeps Transaction methods working', () => {
  it('runs base methods through every Proxy layer', () => {
    // intent: a Proxy as `this` throws "Receiver must be an instance of class Transaction"
    const tx = newScallopTxBlock(makeBuilder());

    tx.moveCall(TARGET, [], ['0x2::sui::SUI']);
    tx.splitCoins(tx.gas, [1]);
    tx.pure.u64(1);
    tx.object.clock();

    expect(tx.getData().commands.map((c) => c.$kind)).toEqual([
      'MoveCall',
      'SplitCoins',
    ]);
    expect(tx.getData().sender).toBe(SENDER);
  });

  it('accepts the base object-form moveCall used by the Pyth client', () => {
    // intent: SuiPythClient calls tx.moveCall({ target, arguments }) on our tx block
    const tx = newScallopTxBlock(makeBuilder());

    tx.moveCall({
      target: TARGET,
      arguments: [],
      typeArguments: ['0x2::sui::SUI'],
    });

    expect(tx.getData().commands[0].MoveCall?.function).toBe('zero');
  });

  it('is still a Transaction, so it can be handed to mysten APIs', () => {
    const tx = newScallopTxBlock(makeBuilder());

    expect(tx).toBeInstanceOf(Transaction);
    expect(Transaction.from(tx).getData().sender).toBe(SENDER);
  });
});

describe('chained module builders', () => {
  it('share one transaction when given a SuiTxBlock', () => {
    // intent: if each builder cloned its input, commands would land in different txs
    const base = new SuiTxBlock();
    const sCoin = newSCoinTxBlock(makeBuilder(), base);
    const spool = newSpoolTxBlock(makeBuilder(), sCoin);

    sCoin.moveCall(TARGET);
    spool.moveCall(TARGET);

    expect(base.getData().commands).toHaveLength(2);
  });

  it('copy a plain Transaction instead of mutating it', () => {
    // intent: callers passing their own Transaction must keep it untouched (v2 behavior)
    const source = new Transaction();
    const tx = newScallopTxBlock(makeBuilder(), source);

    tx.moveCall(TARGET);

    expect(source.getData().commands).toHaveLength(0);
    expect(tx.getData().commands).toHaveLength(1);
  });
});
