import { Transaction } from '@mysten/sui/transactions';
import { SuiObjectArg, SuiTxBlock as SuiKitTxBlock } from '@scallop-io/sui-kit';
import { ScallopParseError } from 'src/errors/ScallopParseError.js';
import ScallopBuilder from 'src/models/scallopBuilder/index.js';
import type { ReadTransport } from 'src/models/scallopQuery/types.js';

/**
 * Resolve the tx block a module builder wraps.
 *
 * A `SuiKitTxBlock` (including the Proxies built on top of one) is reused so
 * chained builders share one transaction. A plain `Transaction` is copied.
 */
export const toSuiKitTxBlock = (init?: Transaction): SuiKitTxBlock =>
  init instanceof SuiKitTxBlock
    ? init
    : init instanceof Transaction
      ? new SuiKitTxBlock(init)
      : new SuiKitTxBlock();

const isPrototypeMethod = (target: object, prop: string | symbol) => {
  if (Object.hasOwn(target, prop)) return false;
  for (
    let proto = Object.getPrototypeOf(target);
    proto;
    proto = Object.getPrototypeOf(proto)
  ) {
    const descriptor = Object.getOwnPropertyDescriptor(proto, prop);
    if (descriptor) return typeof descriptor.value === 'function';
  }
  return false;
};

/**
 * Proxy `get` fallback for tx blocks.
 *
 * `Transaction` keeps its state in `#private` fields, so its methods throw when
 * run with a Proxy as `this`. Bind class methods to the real target. Own
 * properties (e.g. `object`) and getters (e.g. `pure`, `gas`) are returned as-is
 * because binding would drop the members attached to them.
 */
export const getTxBlockMember = (target: object, prop: string | symbol) => {
  const value = Reflect.get(target, prop);
  return prop !== 'constructor' &&
    typeof value === 'function' &&
    isPrototypeMethod(target, prop)
    ? value.bind(target)
    : value;
};

export const getObligationCoinNames = async (
  builder: ScallopBuilder<ReadTransport>,
  obligationId: SuiObjectArg
) => {
  const id =
    typeof obligationId === 'string'
      ? obligationId
      : 'objectId' in obligationId
        ? obligationId.objectId
        : undefined;
  if (id === undefined) {
    throw new ScallopParseError(
      'getObligationCoinNames expects an object id (string) or an object reference'
    );
  }
  const obligation = await builder.query.repos.obligation.getObligationData(id);
  if (!obligation) return undefined;

  const collateralCoinTypes = obligation.collaterals.map((collateral) => {
    return collateral.type;
  });
  const debtCoinTypes = obligation.debts.map((debt) => {
    return debt.type;
  });
  const obligationCoinTypes = [
    ...new Set([...collateralCoinTypes, ...debtCoinTypes]),
  ];
  const obligationCoinNames = obligationCoinTypes.map((coinType) => {
    return builder.utils.parseCoinNameFromType(coinType);
  });
  return obligationCoinNames;
};
