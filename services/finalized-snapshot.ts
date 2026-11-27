import {
  collection,
  doc,
  type DocumentReference,
  type Transaction,
} from "firebase/firestore";

export function snapshotParts<T>(rows: T[]): T[][] {
  const parts: T[][] = [];
  let part: T[] = [],
    bytes = 0,
    totalBytes = 0;
  for (const row of rows) {
    const length = new TextEncoder().encode(JSON.stringify(row)).length + 1;
    // JSON escaping and document overhead leave ample headroom under the document limit.
    if (length > 160000)
      throw new Error("A snapshot entry is too large to finalize.");
    if (bytes + length > 160000) {
      parts.push(part);
      part = [];
      bytes = 0;
    }
    part.push(row);
    bytes += length;
    totalBytes += length;
    if (totalBytes > 3500000 || parts.length >= 450)
      throw new Error(
        "This snapshot exceeds the atomic save limit. Choose a shorter cycle.",
      );
  }
  if (part.length) parts.push(part);
  return parts;
}
export function writeSnapshotParts<T>(
  tx: Transaction,
  ref: DocumentReference,
  parts: T[][],
) {
  for (let i = 0; i < parts.length; i++)
    tx.set(doc(collection(ref, "parts"), String(i)), { rows: parts[i] });
}
