import { q, type Row } from "./db";

/** Active company payment methods (admin → Payment Methods), in display order. */
export async function activePaymentMethods(): Promise<Row[]> {
  return q("SELECT * FROM payment_methods WHERE active ORDER BY sort, id");
}
