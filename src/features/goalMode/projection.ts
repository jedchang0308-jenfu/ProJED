export type GoalProjectionInputRow = Readonly<{
  taskId: string;
  level: number;
  description?: string | null;
  meeting?: string | null;
}>;

export type GoalOwnedCell<T> = Readonly<{
  kind: 'owner';
  value: T;
  rowSpan: number;
}> | Readonly<{
  kind: 'covered';
}> | Readonly<{
  kind: 'empty';
}>;

export type GoalProjectionRow = GoalProjectionInputRow & Readonly<{
  descriptionCell: GoalOwnedCell<string>;
  meetingCell: GoalOwnedCell<string>;
}>;

export type GoalSparseProjection = Readonly<{
  rows: readonly GoalProjectionRow[];
  hasDescriptionColumn: boolean;
  hasMeetingColumn: boolean;
}>;

const normalizeDescription = (value: string | null | undefined): string | null => {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return trimmed ? trimmed : null;
};

const createColumn = () => {
  let owner: { kind: 'owner'; value: string; rowSpan: number } | undefined;
  let ownerLevel = 0;
  return (value: string | null, level: number): GoalOwnedCell<string> => {
    if (value) {
      ownerLevel = level;
      owner = { kind: 'owner', value, rowSpan: 1 };
      return owner;
    }
    if (owner && level > ownerLevel) {
      owner.rowSpan += 1;
      return { kind: 'covered' };
    }
    owner = undefined;
    return { kind: 'empty' };
  };
};

/**
 * Build independent sparse cells for optional task description and meeting
 * note columns. A parent owns a contiguous descendant span only when those
 * descendant rows are blank in the same column; no value is inherited.
 */
export const buildGoalSparseProjection = (
  inputRows: readonly GoalProjectionInputRow[],
): GoalSparseProjection => {
  const descriptionCell = createColumn();
  const meetingCell = createColumn();
  let hasDescriptionColumn = false;
  let hasMeetingColumn = false;
  const rows = inputRows.map(row => {
    const description = normalizeDescription(row.description);
    const meeting = normalizeDescription(row.meeting);
    if (description) hasDescriptionColumn = true;
    if (meeting) hasMeetingColumn = true;
    return {
      ...row, description, meeting,
      descriptionCell: descriptionCell(description, row.level),
      meetingCell: meetingCell(meeting, row.level),
    };
  });
  return { rows, hasDescriptionColumn, hasMeetingColumn };
};
};
