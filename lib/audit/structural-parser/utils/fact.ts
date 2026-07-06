import { Fact } from "../types";

export function createFact<T>(
  value: T,
  source: string,
  page: string,
  type: "raw" | "derived",
  options?: {
    selector?: string;
    rawValue?: any;
  }
): Fact<T> {
  return {
    value,
    source,
    page,
    type,
    collectedAt: new Date().toISOString(),
    ...(options?.selector ? { selector: options.selector } : {}),
    ...(options?.rawValue !== undefined ? { rawValue: options.rawValue } : {})
  };
}
