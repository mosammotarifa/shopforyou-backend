import type { Collection, Document, Filter } from "mongodb";

export const countByField = async <T extends Document>(
  collection: Collection<T>,
  groupField: string,
  match: Filter<T> = {} as Filter<T>,
): Promise<Record<string, number>> => {
  const pipeline: Document[] = [];
  if (Object.keys(match).length > 0) {
    pipeline.push({ $match: match });
  }
  pipeline.push({ $group: { _id: `$${groupField}`, count: { $sum: 1 } } });

  const rows = await collection
    .aggregate<{ _id: string | null; count: number }>(pipeline)
    .toArray();

  const counts: Record<string, number> = {};
  for (const row of rows) {
    if (typeof row._id === "string") {
      counts[row._id] = row.count;
    }
  }
  return counts;
};

export const sumCounts = (counts: Record<string, number>): number =>
  Object.values(counts).reduce((sum, n) => sum + n, 0);
