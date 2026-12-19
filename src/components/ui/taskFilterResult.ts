export type TaskFilterResultStateKind = 'loading' | 'error' | 'true-empty' | 'filtered-zero' | 'results';

export const resolveTaskFilterResultState = ({
  loading,
  error,
  totalTaskCount,
  matchedTaskCount,
}: {
  loading: boolean;
  error: string | null;
  totalTaskCount: number;
  matchedTaskCount: number;
}): TaskFilterResultStateKind => {
  if (loading) return 'loading';
  if (error) return 'error';
  if (totalTaskCount === 0) return 'true-empty';
  if (matchedTaskCount === 0) return 'filtered-zero';
  return 'results';
};
