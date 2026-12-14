import {
  AppCost,
  CostPerAppLineKey,
  amountValue,
} from '../../api/CostPerAppClient';
import { COST_LINE_GROUPS, CostLineGroupKey } from '../costShared';

export interface CostGroup {
  key: CostLineGroupKey;
  lines: ReadonlyArray<CostPerAppLineKey>;
  amount: number | null;
}

export interface AppCostGroups {
  groups: CostGroup[];
  lineAmount: (key: CostPerAppLineKey) => number | null;
  // The total that shares are taken against: null unless every group is
  // measured and the total is above zero.
  shareTotal: number | null;
}

// The sum of a group's lines, or null when any of them is unmeasured.
function sumMeasured(values: Array<number | null>): number | null {
  if (values.some(value => value === null)) return null;
  return values.reduce<number>((sum, value) => sum + (value ?? 0), 0);
}

// The owner's bill in one place: the receipt and the strip both read it.
export function appCostGroups(cost: AppCost): AppCostGroups {
  const lineAmount = (key: CostPerAppLineKey): number | null => {
    const line = cost.lines.find(candidate => candidate.key === key);
    return line ? amountValue(line) : null;
  };
  const groups = COST_LINE_GROUPS.map(group => ({
    key: group.key,
    lines: group.lines,
    amount: sumMeasured(group.lines.map(lineAmount)),
  }));
  const allMeasured = groups.every(group => group.amount !== null);
  const shareTotal =
    allMeasured && cost.total !== null && cost.total > 0 ? cost.total : null;
  return { groups, lineAmount, shareTotal };
}
