import type { HierarchicalTaskViewItem } from '../../utils/taskHierarchy';

export type GoalHierarchyContinuation = Readonly<{
  guideLevel: number;
  ownerTaskId: string;
}>;

export type GoalHierarchyDecoration = Readonly<{
  parentId: string | null;
  isLastVisibleSibling: boolean;
  hasVisibleChildren: boolean;
  ancestorTaskIds: readonly string[];
  ancestorContinuations: readonly GoalHierarchyContinuation[];
  eligibleDescendantCount: number;
}>;

type HierarchyItem = Pick<HierarchicalTaskViewItem, 'id' | 'parentId' | 'level'>;

const parentKey = (parentId: string | null | undefined): string | null => parentId || null;

// A subsequence of a validated full projection already has unique IDs and valid levels.
const hasValidDfsParents = (items: readonly HierarchyItem[]): boolean => {
  const stack: string[] = [];
  for (const item of items) {
    if (item.level > stack.length) return false;
    stack.length = item.level;
    if (item.level > 0 && (!stack[item.level - 1] || parentKey(item.parentId) !== stack[item.level - 1])) return false;
    stack.push(item.id);
  }
  return true;
};

const isRenderedSubsequence = (
  renderedItems: readonly HierarchyItem[],
  fullyExpandedItems: readonly HierarchyItem[],
): boolean => {
  let fullIndex = 0;
  for (const renderedItem of renderedItems) {
    while (fullIndex < fullyExpandedItems.length && fullyExpandedItems[fullIndex].id !== renderedItem.id) fullIndex += 1;
    if (fullIndex >= fullyExpandedItems.length) return false;
    const fullItem = fullyExpandedItems[fullIndex];
    if (fullItem.level !== renderedItem.level || parentKey(fullItem.parentId) !== parentKey(renderedItem.parentId)) return false;
    fullIndex += 1;
  }
  return true;
};

// In valid preorder, the first row outside a subtree gives its exact size.
const buildEligibleDescendantCounts = (items: readonly HierarchyItem[]) => {
  const starts: number[] = [];
  const counts = new Map<string, number>();
  const close = (level: number, end: number) => {
    while (starts.length > level) {
      const start = starts.pop()!;
      counts.set(items[start].id, end - start - 1);
    }
  };
  const seen = new Set<string>();
  for (const [i, item] of items.entries()) {
    if (seen.has(item.id) || !Number.isInteger(item.level) || item.level < 0 || item.level > starts.length) return null;
    seen.add(item.id);
    close(item.level, i);
    if (item.level) {
      const parent = items[starts[item.level - 1]];
      if (!parent.id || parent.id !== parentKey(item.parentId)) return null;
    }
    starts.push(i);
  }
  close(0, items.length);
  return counts;
};

/**
 * Derives visual hierarchy facts from the rendered and
 * fully-expanded rows. It never decides ordering, visibility, ownership, or
 * mutation. Invalid or mismatched projections fail closed to an empty map.
 */
export const buildGoalHierarchyDecorations = ({
  renderedItems,
  fullyExpandedItems,
}: Readonly<{
  renderedItems: readonly HierarchyItem[];
  fullyExpandedItems: readonly HierarchyItem[];
}>): ReadonlyMap<string, GoalHierarchyDecoration> => {
  const eligibleDescendantCounts = buildEligibleDescendantCounts(fullyExpandedItems);
  if (!eligibleDescendantCounts) return new Map();
  if (renderedItems !== fullyExpandedItems
    && (!isRenderedSubsequence(renderedItems, fullyExpandedItems) || !hasValidDfsParents(renderedItems))) return new Map();

  const lastVisibleSiblingByParent = new Map<string | null, string>();
  for (const item of renderedItems) lastVisibleSiblingByParent.set(parentKey(item.parentId), item.id);

  const decorations = new Map<string, GoalHierarchyDecoration>();
  const visibleStack: string[] = [];

  for (const item of renderedItems) {
    visibleStack.length = item.level;
    const ancestorTaskIds = visibleStack.slice(0, item.level);
    const ancestorContinuations: GoalHierarchyContinuation[] = [];
    for (let ancestorLevel = 1; ancestorLevel < item.level; ancestorLevel += 1) {
      const ancestorId = visibleStack[ancestorLevel];
      const ownerTaskId = visibleStack[ancestorLevel - 1];
      if (ancestorId && ownerTaskId && lastVisibleSiblingByParent.get(ownerTaskId) !== ancestorId) {
        ancestorContinuations.push(Object.freeze({
          guideLevel: ancestorLevel - 1,
          ownerTaskId,
        }));
      }
    }

    decorations.set(item.id, Object.freeze({
      parentId: parentKey(item.parentId),
      isLastVisibleSibling: lastVisibleSiblingByParent.get(parentKey(item.parentId)) === item.id,
      hasVisibleChildren: Boolean(item.id) && lastVisibleSiblingByParent.has(item.id),
      ancestorTaskIds: Object.freeze(ancestorTaskIds),
      ancestorContinuations: Object.freeze(ancestorContinuations),
      eligibleDescendantCount: eligibleDescendantCounts.get(item.id) || 0,
    }));
    visibleStack.push(item.id);
  }

  return decorations;
};
