import { doc, runTransaction } from "firebase/firestore";
import { db } from "./firebase";
import { getCurrentUserId } from "./firestore-helpers";
import type { Schedule } from "./schedules";

export async function linkStatement(statementId: string, schedule: Schedule) {
  const uid = getCurrentUserId(),
    occurrenceId = schedule.id + "_" + schedule.next;
  const ref = (family: string, id: string) => doc(db, "users", uid, family, id);
  await runTransaction(db, async (tx) => {
    const [statement, current, link, resolved, occupied] = await Promise.all([
      tx.get(ref("statements", statementId)),
      tx.get(ref("schedules", schedule.id)),
      tx.get(ref("statementLinks", statementId)),
      tx.get(ref("occurrences", occurrenceId)),
      tx.get(ref("occurrenceStatements", occurrenceId)),
    ]);
    if (link.exists() && link.get("occurrenceId") === occurrenceId) return;
    if (
      !statement.exists() ||
      !current.exists() ||
      current.get("next") !== schedule.next ||
      current.get("kind") !== "creditCardPayments" ||
      current.get("template.paymentMethod.id") !== statement.get("cardId") ||
      resolved.exists() ||
      link.exists() ||
      occupied.exists()
    )
      throw new Error(
        "Statement or occurrence changed. Review the available payments.",
      );
    tx.set(ref("statementLinks", statementId), {
      occurrenceId,
      scheduleId: schedule.id,
      next: schedule.next,
    });
    tx.set(ref("occurrenceStatements", occurrenceId), { statementId });
  });
}
