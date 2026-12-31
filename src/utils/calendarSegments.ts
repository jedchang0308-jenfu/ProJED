import dayjs, { type Dayjs } from 'dayjs';

const MAX_VISIBLE_LANES = 3;
type ScheduledTask = { id: string; startDate?: string | null; endDate?: string | null };
type Week<T> = {
    segments: { item: T; col: number; lane: number; span: number; isTaskStart: boolean; isTaskEnd: boolean; isSingleDay: boolean }[];
    overflowByCol: Record<number, number>;
    laneEnds: number[];
};

// 只處理與月曆相交的週，依日曆日計算偏移，避免夏令時間影響欄位。
export function buildWeekSegments<T extends ScheduledTask>(items: readonly T[], weeks: { date: Dayjs }[][]) {
    const rows = weeks.map<Week<T>>(() => ({ segments: [], overflowByCol: {}, laneEnds: [] }));
    if (!weeks.length) return rows;
    const origin = weeks[0][0].date;
    const offsets = new Map<string, number>();
    const dayOffset = (value: string) => {
        if (!offsets.has(value)) offsets.set(value, dayjs(value).startOf('day').diff(origin, 'day'));
        return offsets.get(value)!;
    };

    for (const item of items) {
        const first = item.startDate || item.endDate;
        if (!first) continue;
        const start = dayOffset(first);
        const end = item.startDate && item.endDate ? dayOffset(item.endDate) : start;
        if (!(start <= end)) continue;
        const last = Math.min(weeks.length - 1, Math.floor(end / 7));
        for (let week = Math.max(0, Math.floor(start / 7)); week <= last; week++) {
            const offset = week * 7;
            const col = Math.max(0, start - offset);
            rows[week].segments.push({
                item, col, lane: 0, span: Math.min(6, end - offset) - col + 1,
                isTaskStart: start >= offset, isTaskEnd: end < offset + 7, isSingleDay: start === end,
            });
        }
    }

    for (const row of rows) {
        const { laneEnds, overflowByCol } = row;
        row.segments.sort((a, b) => a.col - b.col || a.item.id.localeCompare(b.item.id));
        // 隱藏的任務只在起始欄計數，不影響前三列的排位。
        row.segments = row.segments.filter(seg => {
            let lane = overflowByCol[seg.col] ? MAX_VISIBLE_LANES : laneEnds.findIndex(end => end < seg.col);
            if (lane < 0) lane = laneEnds.length;
            if (lane === MAX_VISIBLE_LANES) {
                overflowByCol[seg.col] = (overflowByCol[seg.col] || 0) + 1;
                return false;
            }
            seg.lane = lane;
            laneEnds[lane] = seg.col + seg.span - 1;
            return true;
        });
    }
    return rows;
}
